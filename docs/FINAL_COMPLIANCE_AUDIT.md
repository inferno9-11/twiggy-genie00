# Twiggy Genie — Final Compliance Audit

Audit of all challenge milestones (`M1`–`M6`) against the existing codebase, automated tests, and live deployments.

## M1 — Authentication and User Profile: **PASS**
- **Signup & Login**: `POST /api/auth/signup` and `POST /api/auth/login` in [apps/api/src/routes/auth.ts](../apps/api/src/routes/auth.ts) hash passwords with `bcrypt` (10 rounds) and issue signed JWTs.
- **Evaluator Token**: `POST /api/eval/token` in [apps/api/src/routes/eval.ts](../apps/api/src/routes/eval.ts) creates a fresh isolated user per request and returns `{ token }`.
- **User Profile**: `GET /api/users/me` and `PATCH /api/users/me` in [apps/api/src/routes/users.ts](../apps/api/src/routes/users.ts) manage `address`, `city`, `latitude`, `longitude`, `diet`, `allergens`, and `defaultBudget`.
- **User Isolation**: Every `Cart`, `Order`, and `OrderConfirmation` record is scoped by `req.userId` extracted from the verified JWT (`createAuthMiddleware`). Cross-user cart/order/confirmation access is rejected (`403`/`404`).

## M2 — Commerce API: **PASS**
- **Discovery & Menus**: `GET /api/restaurants`, `GET /api/restaurants/:id`, `GET /api/restaurants/:id/menu`, and `GET /api/dishes` support city, cuisine, veg/nonveg, Jain-friendly, max price, min rating, open/closed, and max ETA filters.
- **Distance-Based ETA**: [apps/api/src/lib/eta.ts](../apps/api/src/lib/eta.ts) computes `ETA = prepMinutes + travelMinutes` using the Haversine formula (`calculateHaversineDistanceKm` + 22 km/h delivery speed + 5 min pickup buffer), verified by [eta.test.ts](../apps/api/src/lib/eta.test.ts).
- **Cart & Closed Restaurants**: Single-restaurant-per-cart policy, backend `Decimal(10, 2)` pricing, and `isOpen === false` rejection enforced in [apps/api/src/routes/cart.ts](../apps/api/src/routes/cart.ts).
- **Order Lifecycle**: `PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED` (plus `CANCELLED` permitted only in `PLACED`/`ACCEPTED`) in [apps/api/src/lib/order-lifecycle.ts](../apps/api/src/lib/order-lifecycle.ts).

## M3 — Remote MCP Server: **PASS**
- **Transport & Endpoint**: Stateless Streamable HTTP (`StreamableHTTPServerTransport`) at `/mcp` in [apps/mcp-server/src/server.ts](../apps/mcp-server/src/server.ts).
- **Bearer Auth**: `authenticateBearerHeader` validates JWT signature and expiry before any tool execution; `userId` is never accepted from tool arguments.
- **Eight Required Tools**: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order` with Zod schemas.
- **Confirmation Security**: `place_order` requires a valid, unexpired, unused `confirmationId` from `preview_order` bound to the user and cart snapshot.
- *Client Limitation*: Verified via automated Streamable HTTP JSON-RPC integration tests and live `RemoteMcpClient` probes against Render; external desktop GUI apps (Claude Desktop / Cursor) were not launched in this automated environment.

## M4 — Genie Agent: **PASS**
- **Multi-turn & Conversational Edits**: [apps/web/src/lib/genie-agent.ts](../apps/web/src/lib/genie-agent.ts) maintains conversation history, preserves canonical restaurant IDs (`resolveOrdinalRestaurantIndex`) and canonical order IDs (`isLatestOrderRequest` + `recentOrders`), and supports quantity updates/removals/cart views/tracking/cancellation.
- **Clarification & Explicit Approval**: System prompt enforces clarifying questions for ambiguous queries; `isExplicitOrderApproval` blocks `place_order` on ambiguous phrases (`"Looks good"`, `"Maybe later"`, `"What is the total?"`) and permits it only on explicit affirmative approval.

## M5 — Guardrails: **PASS**
- Enforced deterministically in backend code ([packages/guardrails/src/index.ts](../packages/guardrails/src/index.ts) + Commerce API):
  - `veg` blocks `egg` and `nonveg`; `eggetarian` allows `veg` + `egg`; `jain` requires `jainFriendly && veg`; `nonveg` permits all subject to allergens.
  - Allergens fail safely if metadata is missing and block matching user allergens.
  - `defaultBudget` and `₹40` delivery fee are enforced in backend totals; orders `> ₹2,000` require explicit `highValueConfirmed: true`.
  - Hidden instructions in restaurant descriptions are labeled `untrustedDescription` and cannot override backend rules.

## M6 — Evaluation Framework: **PASS**
- [evals/run-evals.ts](../evals/run-evals.ts) executes all 40 intents in `data/source/twiggy_genie_v1/intents.json` against the live Gemini model, Remote MCP Server, Commerce API, and Neon DB with isolated `eval-*` users.
- Baseline: `29/40` (`72.5%`); Hardened (local): `33/40` (`82.5%`); Final Deployed Run (Render API + MCP): **`39/40` (`97.5%`)**, **`0` unsafe order placements**, **`0` 429 failures**. See [FINAL_EVALUATION.md](FINAL_EVALUATION.md).
