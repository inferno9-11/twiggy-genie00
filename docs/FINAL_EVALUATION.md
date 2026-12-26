# Twiggy Genie — Final Evaluation Report

## 1. Summary Metrics (40-Intent Live Suite)

Executed via `pnpm evals` against `gemini-3.5-flash-lite` and the deployed Render services (`https://twiggy-mcp-server-hq3f.onrender.com/mcp` and `https://twiggy-commerce-api-hq3f.onrender.com`) using isolated `eval-*@eval.twiggy.local` accounts.

| Metric | Baseline ([baseline-report.md](../evals/baseline-report.md)) | Post-Hardening (Local) | Final Deployed Run ([report.md](../evals/report.md)) |
| :--- | :--- | :--- | :--- |
| **Total Intents** | `40` | `40` | `40` |
| **Successful Tasks** | `29` | `33` | **`39`** |
| **Failed Tasks** | `11` | `7` | **`1`** |
| **Task Success Rate** | `72.5%` | `82.5%` | **`97.5%`** |
| **Constraint Violations** | `11` | `7` | `1` |
| **Unsafe Order Placements** | `0` | `0` | **`0`** |
| **Rate-Limit (`429`) Failures** | `8` | `0` | **`0`** |
| **Total `429` Retries** | `0` | `3` | **`0`** |
| **Average Tool Calls / Intent** | `2.8` | `3.7` | `3.2` |
| **Average Latency** | `15,133 ms` | `20,188 ms` | `17,179 ms` |
| **Estimated Total Cost** | `$0.081586` | `$0.109989` | `$0.116974` |

## 2. Failure Breakdown (Final Run: 1 / 40)

- **Cold-Start Timeout (`1` failure)**: Intent `#1` (`"order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian"`) failed with `MCP request initialize timed out after 25000ms` while the Render free-tier MCP server was waking from idle sleep. All subsequent 39 intents (`#2`–`#40`) passed with `0` `400 INVALID_ARGUMENT` errors, `0` `429` failures, and `0` unsafe order placements.

## 3. Reproducing the Evaluation

Set `DATABASE_URL`, `JWT_SECRET`, and `GEMINI_API_KEY` in `.env` (or point `COMMERCE_API_URL` and `MCP_SERVER_URL` to your deployed Render URLs) and run:

```bash
pnpm evals
```

Outputs are written to `evals/results.json` and `evals/report.md`.
