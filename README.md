# Twiggy Genie

AI-powered food discovery and ordering platform built for the **India AI Open Round 2 — AI Engineer (Build)** challenge.

## Overview

Twiggy Genie enables users to discover dishes and restaurants across six Indian cities (`Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`) while strictly respecting dietary preferences (`veg`, `jain`, `eggetarian`, `nonveg`), allergen restrictions, budgets, and delivery constraints.

## Problem Statement

Food-ordering assistants must translate natural-language requests into accurate, safe commerce actions without violating dietary/allergen constraints, ordering from closed restaurants, leaking data across users, or falling victim to prompt injections embedded in untrusted restaurant descriptions.

## Architecture

```text
┌──────────────────────┐       SSE /api/chat       ┌──────────────────────────┐
│  Genie Web App       │ ────────────────────────► │  Gemini 3.5 Flash Lite   │
│  (Next.js 15, :3000) │                           │  + Genie Agent Loop      │
│  + Voice Ordering    │ ◄──────────────────────── │  (Explicit Approval)     │
└──────────┬───────────┘                           └────────────┬─────────────┘
           │ /api/commerce/*                                    │ Streamable HTTP
           │ (Bearer JWT)                                       │ /mcp (Bearer JWT)
           ▼                                                    ▼
┌──────────────────────┐                           ┌──────────────────────────┐
│  Commerce API        │ ◄──────────────────────── │  Remote MCP Server       │
│  (Express, :4000)    │     Internal REST         │  (MCP SDK, :4001/mcp)    │
│  + Guardrails        │                           │  8 Authenticated Tools   │
└──────────┬───────────┘                           └──────────────────────────┘
           │ Prisma ORM
           ▼
┌──────────────────────┐
│  Neon PostgreSQL     │
│  120 Restaurants     │
│  3,000 Dishes        │
└──────────────────────┘
```

1. **Twiggy Commerce API (`apps/api`)** — Node.js + Express backend with PostgreSQL/Prisma, JWT + bcrypt authentication, Haversine ETA calculation, diet/allergen/budget guardrails, and transactional order confirmation.
2. **Remote MCP Server (`apps/mcp-server`)** — Stateless Streamable HTTP Model Context Protocol server (`/mcp`) exposing 8 user-scoped commerce tools.
3. **Genie AI Web Application (`apps/web`)** — Next.js 15 + React 19 conversational UI with streaming tool traces, live cart/order panels, preference memory, and **Web Speech API Voice Ordering**.

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md), [docs/MCP_SERVER.md](docs/MCP_SERVER.md), [docs/GENIE_WEB_APP.md](docs/GENIE_WEB_APP.md), [docs/VOICE_ORDERING.md](docs/VOICE_ORDERING.md), and [docs/FINAL_COMPLIANCE_AUDIT.md](docs/FINAL_COMPLIANCE_AUDIT.md).

## Technology Stack

- **Language**: TypeScript
- **Package Manager / Monorepo**: `pnpm` workspaces
- **Frontend**: Next.js + React (`apps/web`)
- **Backend**: Node.js + Express (`apps/api`)
- **Database & ORM**: PostgreSQL + Prisma (`packages/database`)
- **Validation**: Zod
- **Auth Foundation**: JWT (`jsonwebtoken`) + `bcrypt`
- **Testing**: Vitest

## Repository Structure

```text
twiggy-genie00/
├── apps/
│   ├── web/            # Next.js 15 + React 19 Genie AI web application + Voice Ordering
│   ├── api/            # Express commerce backend (JWT, Prisma, Guardrails, Haversine ETA)
│   └── mcp-server/     # Remote MCP Server (Streamable HTTP, 8 authenticated tools)
├── packages/
│   ├── database/       # Prisma schema, client export, and seeding script
│   ├── shared/         # Shared domain types and constants
│   └── guardrails/     # Dietary, allergen, budget, and prompt-injection guardrails
├── data/
│   ├── source/         # Official dataset ZIP and extracted files (120 restaurants, 3,000 dishes, 40 intents)
│   └── scripts/        # Dataset validation script
├── evals/              # 40-intent evaluation runner and generated reports
├── docs/               # Architecture, MCP, Voice, Deployment, and Audit documentation
├── .github/workflows/  # CI workflow (typecheck, lint, test, dataset:validate)
├── .env.example
├── package.json
├── pnpm-workspace.yaml
├── render.yaml
└── tsconfig.base.json
```

## Prerequisites

- Node.js `>= 20.0.0` (tested on `v22.15.0`)
- `pnpm >= 9.0.0` (tested on `9.15.9`)
- PostgreSQL database (required for running migrations and seeding)

## Installation

```bash
pnpm install
```

## Environment Setup

Copy `.env.example` to `.env` and fill in your credentials:

```bash
cp .env.example .env
```

Required variables (placeholders only — never commit `.env`):
- `DATABASE_URL` — Neon PostgreSQL pooled connection string
- `DATABASE_URL_UNPOOLED` — Neon PostgreSQL direct connection string
- `JWT_SECRET` — Secret key for signing JWTs (minimum 16 characters)
- `PORT` — Commerce API port (default: `4000`)
- `MCP_PORT` — Remote MCP Server port (default: `4001`)
- `COMMERCE_API_URL` — Commerce API base URL (default: `http://localhost:4000`)
- `MCP_SERVER_URL` — Remote MCP endpoint URL (default: `http://localhost:4001/mcp`)
- `GEMINI_API_KEY` — Google AI Studio API key (`gemini-3.5-flash-lite`)

Never commit `.env`.

## Evaluator Token Contract

Generate an isolated evaluator JWT via:

```bash
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanuts"],"city":"Pune","budget":500}'
```

Response:

```json
{
  "token": "..."
}
```

Pass the returned JWT as `Authorization: Bearer <token>` to both Commerce API endpoints and the Remote MCP Server (`/mcp`).

## Order Confirmation Security

`POST /api/orders/preview` (and MCP `preview_order`) creates a short-lived cryptographic `OrderConfirmation` (`conf_*`, 10-minute TTL) bound to `(userId, cartId, cartSnapshot)`. `POST /api/orders` (and MCP `place_order`) verifies ownership, expiry, and snapshot equality (`409 CART_MODIFIED` if the cart changed), enforces explicit `highValueConfirmed: true` above ₹2,000, and atomically marks `usedAt` inside a Prisma transaction.

## Evaluation Results

Latest 40-intent live evaluation (`pnpm evals` with `gemini-3.5-flash-lite` against deployed Render API & MCP Server):
- **Baseline**: `29 / 40` (`72.5%`), `8` rate-limit 429 failures, `0` unsafe orders ([evals/baseline-report.md](evals/baseline-report.md))
- **Final Deployed Run**: **`39 / 40` (`97.5%`)**, **`0` rate-limit 429 failures**, **`0` unsafe orders**, avg `3.2` tool calls/intent, `17,179 ms` avg latency, `$0.116974` total cost ([evals/report.md](evals/report.md), [docs/FINAL_EVALUATION.md](docs/FINAL_EVALUATION.md))

## Dataset Setup & Validation

The official dataset archive is stored at `data/source/twiggy_genie_v1.zip` and extracted to `data/source/twiggy_genie_v1/`.

Validate dataset counts, ID preservation (`R001`–`R120`, `D0001`–`D3000`), relationships, allergens, and dietary flags:

```bash
pnpm dataset:validate
```

See [docs/DATASET.md](docs/DATASET.md) for details.

## Database Setup & Seeding

1. Generate the Prisma client:
   ```bash
   pnpm db:generate
   ```
2. Apply migrations (requires a running PostgreSQL instance configured in `.env`):
   ```bash
   pnpm db:migrate
   ```
3. Seed all 120 restaurants and 3,000 dishes (idempotent upsert, preserves original IDs):
   ```bash
   pnpm db:seed
   ```

## Verification Commands

```bash
pnpm typecheck
pnpm lint
pnpm test
pnpm dataset:validate
```

## Current Implementation Status

- **Implemented (Phase 1 & Phase 2)**:
  - `pnpm` workspace monorepo structure and TypeScript/ESLint/Vitest configuration
  - Neon PostgreSQL setup (`DATABASE_URL` + `DATABASE_URL_UNPOOLED`), initial Prisma migration, and idempotent seeding of all 120 restaurants (`R001`–`R120`) and 3,000 dishes (`D0001`–`D3000`)
  - **Twiggy Commerce API (`apps/api`)**:
    - `GET /health`
    - Auth & Profile: `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/users/me`, `PATCH /api/users/me`
    - Evaluator Token: `POST /api/eval/token` (creates a fresh isolated user per request and returns `{ token }`)
    - Discovery & Menu: `GET /api/restaurants`, `GET /api/restaurants/:id`, `GET /api/restaurants/:id/menu`, `GET /api/dishes` (with Haversine ETA calculation)
    - Cart: `GET /api/cart`, `POST /api/cart/items`, `PATCH /api/cart/items/:itemId`, `DELETE /api/cart/items/:itemId`, `DELETE /api/cart`
    - Orders & Lifecycle: `POST /api/orders/preview`, `POST /api/orders` (alias `/api/orders/place`), `GET /api/orders`, `GET /api/orders/:id`, `GET /api/orders/:id/track`, `POST /api/orders/:id/advance` (alias `/simulate`), `POST /api/orders/:id/cancel`
  - **Guardrails (`packages/guardrails`)**: Deterministic backend enforcement for `veg`, `jain`, `eggetarian`, `nonveg`, fail-safe allergen blocking, budget limits, `> ₹2,000` high-value confirmation, and closed restaurant rejection
  - **Remote MCP Server (`apps/mcp-server`)**:
    - Streamable HTTP endpoint at `http://localhost:4001/mcp` (`GET /health` at `http://localhost:4001/health`)
    - Bearer JWT authentication (`Authorization: Bearer <token>`, compatible with `POST /api/eval/token`)
    - Exposes exactly 8 tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`
    - See [docs/MCP_SERVER.md](docs/MCP_SERVER.md) for MCP Inspector, Claude Desktop, and Cursor configuration
  - **Genie AI Web Application (`apps/web`)**:
    - Next.js 15 + React 19 conversational ordering UI with Sign In, Sign Up, and Quick Eval auth
    - Streaming SSE chat (`POST /api/chat`) connected to the Remote MCP Server (`http://localhost:4001/mcp`) with visible tool traces
    - Live Cart, Order Confirmation (`preview_order` -> explicit approval -> `place_order`), Order Tracking/Cancellation, Dietary Profile, and **Web Speech API Voice Ordering** ([docs/VOICE_ORDERING.md](docs/VOICE_ORDERING.md))
    - See [docs/GENIE_WEB_APP.md](docs/GENIE_WEB_APP.md)
  - **Evaluation Framework (`evals/`)**:
    - Automated 40-intent evaluation runner (`pnpm evals`) generating `evals/results.json` and `evals/report.md`

## Running Locally

Start all three services (Commerce API, Remote MCP Server, and Genie Web App):

```bash
pnpm --filter @twiggy/api dev
pnpm --filter @twiggy/mcp-server dev
pnpm --filter @twiggy/web dev
```

Run the 40-intent evaluation suite (requires `OPENAI_API_KEY` or `GEMINI_API_KEY` in `.env`):

```bash
pnpm evals
```

## Phase Roadmap

1. **Phase 1 (Done)**: Foundation, GitHub setup, dataset validation, Prisma schema & seeding.
2. **Phase 2 (Done)**: Neon PostgreSQL setup & Twiggy Commerce API (auth, eval token, discovery, guardrails, cart, preview/place confirmation, order lifecycle).
3. **Phase 3 (Done)**: Remote MCP server (Streamable HTTP) with bearer JWT auth and 8 commerce tools.
4. **Phase 4 (Done)**: Genie AI Next.js web application and 40-intent evaluation framework.
