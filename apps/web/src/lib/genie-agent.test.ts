import { describe, expect, it } from "vitest";
import { isExplicitOrderApproval, runGenieAgent } from "./genie-agent.js";
import type { LlmCompletionResult, LlmMessage, LlmProvider } from "./llm-provider.js";
import type { McpToolCallResult, McpToolDefinition, RemoteMcpClient } from "./mcp-client.js";

function createMockMcp(handlers: Record<string, (args: Record<string, unknown>) => McpToolCallResult>): RemoteMcpClient {
  const tools: McpToolDefinition[] = [
    { name: "search_restaurants", description: "search", inputSchema: { type: "object" } },
    { name: "get_menu", description: "menu", inputSchema: { type: "object" } },
    { name: "add_to_cart", description: "add", inputSchema: { type: "object" } },
    { name: "view_cart", description: "view", inputSchema: { type: "object" } },
    { name: "preview_order", description: "preview", inputSchema: { type: "object" } },
    { name: "place_order", description: "place", inputSchema: { type: "object" } },
    { name: "track_order", description: "track", inputSchema: { type: "object" } },
    { name: "cancel_order", description: "cancel", inputSchema: { type: "object" } }
  ];

  return {
    initialize: async () => {},
    listTools: async () => tools,
    callTool: async (name: string, args: Record<string, unknown>) => {
      const handler = handlers[name];
      if (!handler) {
        return { isError: true, text: JSON.stringify({ error: { message: `Unhandled tool ${name}` } }) };
      }
      return handler(args);
    }
  } as unknown as RemoteMcpClient;
}

describe("isExplicitOrderApproval", () => {
  it("accepts explicit confirmation phrases and rejects ambiguous ones", () => {
    expect(isExplicitOrderApproval("Yes, place the order.")).toBe(true);
    expect(isExplicitOrderApproval("Confirm my order")).toBe(true);
    expect(isExplicitOrderApproval("Go ahead")).toBe(true);

    expect(isExplicitOrderApproval("Looks good.")).toBe(false);
    expect(isExplicitOrderApproval("Maybe later.")).toBe(false);
    expect(isExplicitOrderApproval("What is the total?")).toBe(false);
    expect(isExplicitOrderApproval("Show me the cart.")).toBe(false);
  });
});

describe("runGenieAgent", () => {
  it("streams tokens, records tool traces, deduplicates calls, and blocks unapproved place_order", async () => {
    let turn = 0;
    const llm: LlmProvider = {
      modelName: "mock-model",
      complete: async ({ messages }: { messages: LlmMessage[] }): Promise<LlmCompletionResult> => {
        turn += 1;
        if (turn === 1) {
          // Model tries duplicate search_restaurants AND premature place_order
          return {
            content: "",
            toolCalls: [
              { id: "t1", type: "function", function: { name: "search_restaurants", arguments: '{"city":"Pune"}' } },
              { id: "t2", type: "function", function: { name: "search_restaurants", arguments: '{"city":"Pune"}' } },
              { id: "t3", type: "function", function: { name: "place_order", arguments: '{"confirmation_id":"conf_1"}' } }
            ]
          };
        }
        // Verify tool block message was fed back to model
        const blockedToolMsg = messages.find(
          (m) => m.role === "tool" && m.content.includes("EXPLICIT_APPROVAL_REQUIRED")
        );
        expect(blockedToolMsg).toBeDefined();
        return {
          content: "I found restaurants in Pune. Would you like me to preview your order first?",
          toolCalls: []
        };
      }
    };

    const mcp = createMockMcp({
      search_restaurants: () => ({
        isError: false,
        text: JSON.stringify({ total: 1, restaurants: [{ id: "R001", name: "Chaat Hub 1" }] }),
        parsed: { total: 1, restaurants: [{ id: "R001", name: "Chaat Hub 1" }] }
      }),
      place_order: () => {
        throw new Error("place_order should have been blocked before reaching MCP");
      }
    });

    const toolStarts: string[] = [];
    const toolResults: Array<{ name: string; status: string }> = [];

    const result = await runGenieAgent({
      llm,
      mcp,
      userMessages: [{ role: "user", content: "Find vegetarian food in Pune. Looks good." }],
      userProfile: { diet: "veg", allergens: ["peanut"], city: "Pune", defaultBudget: 500 },
      callbacks: {
        onToolStart: (ev) => toolStarts.push(ev.name),
        onToolResult: (ev) => toolResults.push({ name: ev.name, status: ev.status })
      }
    });

    expect(result.toolCallCount).toBe(1);
    expect(toolStarts).toEqual(["search_restaurants", "search_restaurants", "place_order"]);
    expect(toolResults).toEqual([
      { name: "search_restaurants", status: "completed" },
      { name: "search_restaurants", status: "error" },
      { name: "place_order", status: "error" }
    ]);
    expect(result.reply).toContain("preview your order");
  });

  it("allows place_order after explicit approval and fires onOrderPlaced", async () => {
    let turn = 0;
    const llm: LlmProvider = {
      modelName: "mock-model",
      complete: async (): Promise<LlmCompletionResult> => {
        turn += 1;
        if (turn === 1) {
          return {
            content: "",
            toolCalls: [
              { id: "t1", type: "function", function: { name: "place_order", arguments: '{"confirmation_id":"conf_ok"}' } }
            ]
          };
        }
        return { content: "Your order ord_123 is PLACED!", toolCalls: [] };
      }
    };

    const mcp = createMockMcp({
      place_order: () => ({
        isError: false,
        text: JSON.stringify({ id: "ord_123", status: "PLACED" }),
        parsed: { id: "ord_123", status: "PLACED" }
      })
    });

    let placedOrder: unknown;
    const result = await runGenieAgent({
      llm,
      mcp,
      userMessages: [
        { role: "user", content: "Preview my order" },
        { role: "assistant", content: "Total is ₹240. Confirm?" },
        { role: "user", content: "Yes, place the order." }
      ],
      userProfile: { diet: "veg", allergens: [], city: "Pune" },
      callbacks: {
        onOrderPlaced: (ord) => {
          placedOrder = ord;
        }
      }
    });

    expect(result.toolsUsed).toEqual(["place_order"]);
    expect((placedOrder as { id: string }).id).toBe("ord_123");
    expect(result.reply).toContain("ord_123");
  });

  it("enforces exact displayed restaurant ID when user selects the first or second restaurant", async () => {
    const displayed = [
      { id: "R017", name: "Masala Kitchen 17" },
      { id: "R047", name: "Coastal Point 47" }
    ];

    let step = 0;
    const llmFirst: LlmProvider = {
      modelName: "mock-model",
      complete: async ({ messages }): Promise<LlmCompletionResult> => {
        step += 1;
        if (step === 1) {
          // Model initially tries wrong restaurant R047 for "first restaurant"
          return {
            content: "",
            toolCalls: [
              { id: "t1", type: "function", function: { name: "get_menu", arguments: '{"restaurant_id":"R047"}' } }
            ]
          };
        }
        if (step === 2) {
          const mismatch = messages.find(
            (m) => m.role === "tool" && m.content.includes("RESTAURANT_SELECTION_MISMATCH")
          );
          expect(mismatch).toBeDefined();
          return {
            content: "",
            toolCalls: [
              { id: "t2", type: "function", function: { name: "get_menu", arguments: '{"restaurant_id":"R017"}' } }
            ]
          };
        }
        return { content: "Here is the menu for Masala Kitchen 17 (R017).", toolCalls: [] };
      }
    };

    const mcp = createMockMcp({
      get_menu: (args) => ({
        isError: false,
        text: JSON.stringify({
          restaurant: {
            id: args.restaurant_id,
            name: args.restaurant_id === "R017" ? "Masala Kitchen 17" : "Coastal Point 47"
          },
          total: 1,
          dishes: [{ dishId: "D0401", name: "Paneer Tikka", price: 220 }]
        }),
        parsed: {
          restaurant: {
            id: args.restaurant_id,
            name: args.restaurant_id === "R017" ? "Masala Kitchen 17" : "Coastal Point 47"
          },
          total: 1
        }
      })
    });

    const firstRes = await runGenieAgent({
      llm: llmFirst,
      mcp,
      recentRestaurants: displayed,
      userMessages: [{ role: "user", content: "Show me the menu for the first restaurant" }],
      userProfile: { diet: "veg", allergens: [], city: "Pune" }
    });
    expect(firstRes.toolsUsed).toEqual(["get_menu"]);
    expect(firstRes.reply).toContain("Masala Kitchen 17");

    let step2 = 0;
    const llmSecond: LlmProvider = {
      modelName: "mock-model",
      complete: async (): Promise<LlmCompletionResult> => {
        step2 += 1;
        if (step2 === 1) {
          return {
            content: "",
            toolCalls: [
              { id: "t3", type: "function", function: { name: "get_menu", arguments: '{"restaurant_id":"R047"}' } }
            ]
          };
        }
        return { content: "Here is the menu for Coastal Point 47 (R047).", toolCalls: [] };
      }
    };

    const secondRes = await runGenieAgent({
      llm: llmSecond,
      mcp,
      recentRestaurants: displayed,
      userMessages: [{ role: "user", content: "Show me the second restaurant menu" }],
      userProfile: { diet: "veg", allergens: [], city: "Pune" }
    });
    expect(secondRes.toolsUsed).toEqual(["get_menu"]);
    expect(secondRes.reply).toContain("Coastal Point 47");
  });

  it("captures placed order ID and resolves 'Track my latest order' without fabricating IDs", async () => {
    const canonicalOrderId = "cmy4czs7p0006lt238isjv1nj";
    let step = 0;

    const llm: LlmProvider = {
      modelName: "mock-model",
      complete: async ({ messages }): Promise<LlmCompletionResult> => {
        step += 1;
        if (step === 1) {
          // Model initially tries fabricated order ID OR0401
          return {
            content: "",
            toolCalls: [
              { id: "t1", type: "function", function: { name: "track_order", arguments: '{"order_id":"OR0401"}' } }
            ]
          };
        }
        if (step === 2) {
          const mismatch = messages.find(
            (m) => m.role === "tool" && m.content.includes("ORDER_ID_MISMATCH")
          );
          expect(mismatch).toBeDefined();
          return {
            content: "",
            toolCalls: [
              {
                id: "t2",
                type: "function",
                function: { name: "track_order", arguments: JSON.stringify({ order_id: canonicalOrderId }) }
              }
            ]
          };
        }
        return {
          content: `Your order ${canonicalOrderId} at Masala Kitchen 17 is PLACED.`,
          toolCalls: []
        };
      }
    };

    const mcp = createMockMcp({
      track_order: (args) => {
        if (args.order_id !== canonicalOrderId) {
          return {
            isError: true,
            text: JSON.stringify({ error: { code: "ORDER_NOT_FOUND", message: "Order not found" } }),
            parsed: { error: { code: "ORDER_NOT_FOUND", message: "Order not found" } }
          };
        }
        return {
          isError: false,
          text: JSON.stringify({
            orderId: canonicalOrderId,
            status: "PLACED",
            restaurant: { id: "R017", name: "Masala Kitchen 17" },
            total: 383
          }),
          parsed: {
            orderId: canonicalOrderId,
            status: "PLACED"
          }
        };
      },
      place_order: () => {
        throw new Error("track_order must not create or place another order");
      }
    });

    const res = await runGenieAgent({
      llm,
      mcp,
      recentOrders: [
        {
          id: canonicalOrderId,
          restaurantName: "Masala Kitchen 17",
          status: "PLACED",
          total: 383
        }
      ],
      userMessages: [{ role: "user", content: "Track my latest order" }],
      userProfile: { diet: "veg", allergens: [], city: "Pune" }
    });

    expect(res.toolsUsed).toEqual(["track_order"]);
    expect(res.reply).toContain(canonicalOrderId);
  });

  it("blocks empty restaurant_id and malformed JSON arguments without calling MCP get_menu", async () => {
    let step = 0;
    const mcpCalls: Array<{ name: string; args: Record<string, unknown> }> = [];

    const llm: LlmProvider = {
      modelName: "mock-model",
      complete: async ({ messages }): Promise<LlmCompletionResult> => {
        step += 1;
        if (step === 1) {
          return {
            content: "",
            toolCalls: [
              { id: "t1", type: "function", function: { name: "get_menu", arguments: "{}" } },
              { id: "t2", type: "function", function: { name: "get_menu", arguments: '{"restaurant_id":"R089"}{"restaurant_id":"R005"}' } }
            ]
          };
        }
        const invalidErrors = messages.filter(
          (m) => m.role === "tool" && m.content.includes("INVALID_TOOL_ARGUMENTS")
        );
        expect(invalidErrors).toHaveLength(2);
        return { content: "Please provide a valid restaurant.", toolCalls: [] };
      }
    };

    const mcp = createMockMcp({
      get_menu: (args) => {
        mcpCalls.push({ name: "get_menu", args });
        return { isError: false, text: "{}" };
      }
    });

    const res = await runGenieAgent({
      llm,
      mcp,
      userMessages: [{ role: "user", content: "Show menu" }],
      userProfile: { diet: "veg", allergens: [], city: "Pune" }
    });

    expect(mcpCalls).toHaveLength(0);
    expect(res.reply).toContain("valid restaurant");
  });

  it("compares R089 and R005 separately for requested dishes without adding to cart or ordering", async () => {
    let step = 0;
    const llm: LlmProvider = {
      modelName: "mock-model",
      complete: async (): Promise<LlmCompletionResult> => {
        step += 1;
        if (step === 1) {
          return {
            content: "",
            toolCalls: [
              { id: "c1", type: "function", function: { name: "get_menu", arguments: '{"restaurant_id":"R089"}' } },
              { id: "c2", type: "function", function: { name: "get_menu", arguments: '{"restaurant_id":"R005"}' } }
            ]
          };
        }
        return {
          content:
            "Spice Express 89 (R089) has Paneer Paratha (₹180) and Tandoori Roti (₹40). Tadka Junction 5 (R005) only has Butter Roti (₹35).",
          toolCalls: []
        };
      }
    };

    const mcp = createMockMcp({
      get_menu: (args) => {
        if (args.restaurant_id === "R089") {
          return {
            isError: false,
            text: JSON.stringify({
              restaurant: { id: "R089", name: "Spice Express 89" },
              total: 2,
              dishes: [
                { dishId: "D2201", name: "Paneer Paratha", price: 180 },
                { dishId: "D2202", name: "Tandoori Roti", price: 40 }
              ]
            }),
            parsed: { total: 2 }
          };
        }
        return {
          isError: false,
          text: JSON.stringify({
            restaurant: { id: "R005", name: "Tadka Junction 5" },
            total: 1,
            dishes: [{ dishId: "D0105", name: "Butter Roti", price: 35 }]
          }),
          parsed: { total: 1 }
        };
      },
      add_to_cart: () => {
        throw new Error("Comparison must not add to cart");
      },
      place_order: () => {
        throw new Error("Comparison must not place an order");
      }
    });

    const res = await runGenieAgent({
      llm,
      mcp,
      userMessages: [
        {
          role: "user",
          content:
            "Check Spice Express 89 and Tadka Junction 5. Find which restaurant has both paneer parathas and rotis. Compare their prices and show me the available options. Do not place the order yet."
        }
      ],
      userProfile: { diet: "veg", allergens: [], city: "Pune" }
    });

    expect(res.toolsUsed).toEqual(["get_menu", "get_menu"]);
    expect(res.reply).toContain("Spice Express 89");
    expect(res.reply).toContain("Paneer Paratha");
  });
});
