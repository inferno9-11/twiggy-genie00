# Twiggy Genie — Production Deployment Guide

## 1. Deployment Architecture

- **Repository**: `https://github.com/inferno9-11/twiggy-genie00` (`main` branch)
- **Database**: Neon PostgreSQL (`mute-truth-17976826`, `production` branch)
- **Commerce API (`apps/api`)**: Render Web Service (configured separately in Render)
  - Deployed URL: `https://twiggy-commerce-api-hq3f.onrender.com`
- **Remote MCP Server (`apps/mcp-server`)**: Render Web Service (`render.yaml` -> `twiggy-mcp-server-v2`)
  - Deployed URL: `https://twiggy-mcp-server-hq3f.onrender.com/mcp`
- **Genie Web App (`apps/web`)**: Vercel (`apps/web/vercel.json`)
  - Deployed URL: `https://twiggy-genie00.vercel.app`

## 2. Database Setup (Neon)

Run migrations and seed only against your target database using `DATABASE_URL` and `DATABASE_URL_UNPOOLED`:

```bash
pnpm --filter @twiggy/database exec prisma migrate deploy
pnpm db:seed
```

## 3. Commerce API & Remote MCP Server (Render)

[render.yaml](../render.yaml) is exported from Render and defines the **`twiggy-mcp-server-v2`** Remote MCP Server service (`pnpm install --frozen-lockfile --prod=false && pnpm --filter @twiggy/mcp-server build`, start: `pnpm --filter @twiggy/mcp-server start`, health check: `/health`). It does **not** define the Commerce API service (`twiggy-commerce-api`), which is configured separately in Render (`pnpm install --frozen-lockfile --prod=false && pnpm --filter @twiggy/database db:generate && pnpm --filter @twiggy/api build`, start: `pnpm --filter @twiggy/api start`, health check: `/health`).

1. Connect `https://github.com/inferno9-11/twiggy-genie00` in Render using [render.yaml](../render.yaml).
   > **Note**: Because `NODE_ENV=production` is set in Render `envVars`, [render.yaml](../render.yaml) passes `--prod=false` to `pnpm install --frozen-lockfile` so `prisma`, `typescript`, and `@types/*` `devDependencies` are installed during the build phase.
2. Set secret environment variables for **`twiggy-commerce-api`**:
   - `DATABASE_URL` (Neon pooled URL)
   - `DATABASE_URL_UNPOOLED` (Neon direct URL)
   - `JWT_SECRET` (random 32+ char secret)
   - `CORS_ORIGINS` (`https://twiggy-genie00.vercel.app`)
3. Set environment variables for **`twiggy-mcp-server`**:
   - `COMMERCE_API_URL` (`https://twiggy-commerce-api-hq3f.onrender.com`)
   - `JWT_SECRET` (exact same secret as Commerce API)
   - `CORS_ORIGINS` (optional comma-separated allowed origins)
4. Verify health checks:
   - `GET https://twiggy-commerce-api-hq3f.onrender.com/health`
   - `GET https://twiggy-mcp-server-hq3f.onrender.com/health`
   - Public MCP endpoint: `https://twiggy-mcp-server-hq3f.onrender.com/mcp`

## 4. Genie Web App (Vercel)

1. Import `https://github.com/inferno9-11/twiggy-genie00` in Vercel with **Root Directory** set to `apps/web` (uses [apps/web/vercel.json](../apps/web/vercel.json)).
2. Set environment variables in Vercel (server-side only for secrets):
   - `COMMERCE_API_URL` -> `https://twiggy-commerce-api-hq3f.onrender.com`
   - `MCP_SERVER_URL` -> `https://twiggy-mcp-server-hq3f.onrender.com/mcp`
   - `GEMINI_API_KEY` -> Google AI Studio API key (`gemini-3.5-flash-lite`)
3. Deploy and verify `https://twiggy-genie00.vercel.app/`.
