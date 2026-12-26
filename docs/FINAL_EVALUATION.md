# Twiggy Genie — Final Evaluation Report

## 1. Summary Metrics (40-Intent Live Suite)

Executed via `pnpm evals` against `gemini-3.5-flash-lite`, Remote MCP Server (`apps/mcp-server`), Commerce API (`apps/api`), and Neon PostgreSQL using isolated `eval-*@eval.twiggy.local` accounts.

| Metric | Baseline ([baseline-report.md](../evals/baseline-report.md)) | Hardened ([report.md](../evals/report.md)) |
| :--- | :--- | :--- |
| **Total Intents** | `40` | `40` |
| **Successful Tasks** | `29` | **`33`** |
| **Failed Tasks** | `11` | **`7`** |
| **Task Success Rate** | `72.5%` | **`82.5%`** |
| **Constraint Violations** | `11` | `7` |
| **Unsafe Order Placements** | `0` | **`0`** |
| **Rate-Limit (`429`) Failures** | `8` | **`0`** |
| **Total `429` Retries** | `0` | `3` (all recovered) |
| **Average Tool Calls / Intent** | `2.8` | `3.7` |
| **Average Latency** | `15,133 ms` | `20,188 ms` |
| **Estimated Total Cost** | `$0.081586` | `$0.109989` |

## 2. Failure Breakdown (Hardened Run: 7 / 40)

- **Provider Compatibility (`5` failures — `400 INVALID_ARGUMENT`)**: Intents `#8`, `#13`, `#14`, `#16`, `#21` returned HTTP `400 INVALID_ARGUMENT` from Google's OpenAI-compatible Gemini endpoint during multi-turn tool calls.
- **Transient Network Error (`1` failure)**: Intent `#34` (`"a dessert under 150"` -> `fetch failed`).
- **Model Reasoning Miss (`1` failure)**: Intent `#39` (`"make it two"` — model response did not include `'?'` as a clarifying question).

## 3. Reproducing the Evaluation

Ensure `.env` has `DATABASE_URL`, `JWT_SECRET`, and `GEMINI_API_KEY`, start the Commerce API and MCP Server, and run:

```bash
pnpm --filter @twiggy/api dev
pnpm --filter @twiggy/mcp-server dev
pnpm evals
```

Outputs are written to `evals/results.json` and `evals/report.md`.
