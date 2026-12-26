import { afterEach, describe, expect, it, vi } from "vitest";
import { OpenAiCompatibleProvider } from "./llm-provider.js";

describe("OpenAiCompatibleProvider", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("accumulates parallel Gemini tool calls sharing index=0 by distinct id without concatenating", async () => {
    const sse =
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_r089","function":{"name":"get_menu","arguments":"{\\"restaurant_id\\":\\"R089\\"}"}}]}}]}\n\n' +
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_r005","function":{"name":"get_menu","arguments":"{\\"restaurant_id\\":\\"R005\\"}"}}]}}]}\n\n' +
      "data: [DONE]\n\n";

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(new Response(sse, { status: 200 }))
    );

    const provider = new OpenAiCompatibleProvider({
      apiKey: "test-key",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-3.5-flash-lite"
    });

    const result = await provider.complete({
      messages: [{ role: "user", content: "Compare R089 and R005" }],
      tools: []
    });

    expect(result.toolCalls).toHaveLength(2);
    expect(result.toolCalls[0]).toMatchObject({
      id: "call_r089",
      function: { name: "get_menu", arguments: '{"restaurant_id":"R089"}' }
    });
    expect(result.toolCalls[1]).toMatchObject({
      id: "call_r005",
      function: { name: "get_menu", arguments: '{"restaurant_id":"R005"}' }
    });
  });

  it("surfaces Gemini 400 INVALID_ARGUMENT errors clearly", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(
        new Response(
          JSON.stringify({
            error: {
              code: 400,
              message: "Request contains an invalid argument.",
              status: "INVALID_ARGUMENT"
            }
          }),
          { status: 400 }
        )
      )
    );

    const provider = new OpenAiCompatibleProvider({
      apiKey: "test-key",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai",
      model: "gemini-3.5-flash-lite"
    });

    await expect(
      provider.complete({
        messages: [{ role: "user", content: "Test" }],
        tools: []
      })
    ).rejects.toThrow(/LLM provider error \(400\).*INVALID_ARGUMENT/);
  });
});
