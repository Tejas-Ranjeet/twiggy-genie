# Twiggy Genie — AI Food Ordering over MCP

Order food from any MCP-capable AI assistant (**Claude Desktop**, **Cursor**, **MCP Inspector**) or from **Genie**, Twiggy's built-in conversational AI web app — backed by a deterministic SQLite commerce API, server-side `confirmation_id` enforcement, and code-level safety guardrails.

---

## Live Deployment & Repository

- **Live App:** https://twiggygenie.tejaslabs.xyz
- **Remote MCP Endpoint:** https://twiggygenie.tejaslabs.xyz/mcp
- **GitHub Repository:** https://github.com/Tejas-Ranjeet/twiggy-genie
- **Demo Account:** `demo@twiggy.in` / `demo1234` (City: `Bengaluru`, Diet: `veg`, Allergens: `peanut`, Default Budget: `₹500`)

---

## Features & Implementation Status

| Capability | Status | Implementation |
| --- | --- | --- |
| **Auth & Profile** (`veg`, `nonveg`, `jain`, `eggetarian`, allergens, budget, address) | Complete | `src/server/auth.ts`, `src/server/routes/authRoutes.ts`, `POST /api/eval/token` |
| **Commerce API** (filters, Haversine + prep ETA, menus, cart, order simulator) | Complete | `src/server/services/commerce.ts`, `src/server/routes/commerceRoutes.ts`, `src/server/utils/geo.ts` |
| **Remote MCP Server** (`/mcp`, Streamable HTTP, 8 typed tools, Bearer auth) | Complete | `src/server/mcp/http.ts`, `src/server/mcp/tools.ts` |
| **Genie AI Agent** (multi-turn edits, clarifying questions, ambiguous-restaurant guard) | Complete | `src/server/agent/genie.ts` |
| **Code-Level Guardrails** (diet, allergens, `> ₹2,000` re-confirm, prompt-injection defense, cart conflict) | Complete | `src/server/services/guardrails.ts`, `src/server/services/commerce.ts`, `src/server/agent/genie.ts` |
| **End-to-End Evaluation Suite** (40 sample intents + metrics) | Complete | `src/eval/run-eval.ts`, `eval-results.json` |
| **Streaming Chat & Tool-Call Trace** (SSE) | Complete | `src/server/routes/chatRoutes.ts`, `src/client/App.tsx` |
| **Preference Memory & Pattern Analyzer** | Complete | `src/server/services/recommender.ts`, `src/server/services/userPatternAnalyzer.ts` |
| **Live Order Tracking** (SSE pushed to chat & Orders panel) | Complete | `GET /api/orders/stream/live`, `scheduleOrderLifecycle` |
| **Continuous Voice Chat (EN & Hinglish/HI)** | Complete | `src/server/services/voiceService.ts`, `src/server/routes/voiceRoutes.ts` (`en-IN-NeerjaNeural`, `hi-IN-SwaraNeural`, optional local VoiceStudio) |
| **Group Ordering, Weather Context, Food Twin & What-If Engine** | Complete | `src/server/routes/groupRoutes.ts`, `src/server/services/foodTwin.ts`, `src/server/services/whatIfEngine.ts`, `src/server/utils/weather.ts` |

---

## Quick Start

### 1. Prerequisites
- **Node.js 22+** (uses built-in `node:sqlite`)
- An OpenAI-compatible tool-calling API key (`LLM_API_KEY` for Gemini or Groq)

### 2. Environment Setup
Copy `.env.example` to `.env` and configure your keys:

```bash
cp .env.example .env
```

Key variables in `.env.example`:
- `PORT=3000`
- `JWT_SECRET=...`
- `LLM_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/`
- `LLM_MODEL=gemini-3.5-flash-lite`
- `LLM_API_KEY=<your-key>`
- `GROQ_API_KEY=<optional-fallback-key>`
- `DB_PATH=./twiggy.db`

### 3. Install, Seed, Build & Run

```bash
npm install
npm run db:seed
npm run build
npm start
```

The web app runs at `http://localhost:3000` and the remote Streamable HTTP MCP server runs at `http://localhost:3000/mcp`.

---

## Automated Testing & MCP Client Setup

### Test Token Endpoint (`POST /api/eval/token`)
Creates a fresh isolated user with the requested profile and returns a Bearer JWT usable on both REST endpoints and `/mcp`:

```bash
curl -X POST https://twiggygenie.tejaslabs.xyz/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

Response (`201 Created`):

```json
{
  "token": "<jwt-bearer-token>"
}
```

### Connecting via MCP Inspector / Claude Desktop / Cursor
1. Obtain a Bearer token from `POST /api/eval/token` or `POST /api/auth/login`.
2. Connect your Streamable HTTP MCP client to:
   - **URL:** `https://twiggygenie.tejaslabs.xyz/mcp` (or `http://localhost:3000/mcp` locally)
   - **Header:** `Authorization: Bearer <token>`
3. Exposed tools:
   - `search_restaurants`
   - `get_menu`
   - `add_to_cart`
   - `view_cart`
   - `preview_order`
   - `place_order`
   - `track_order`
   - `cancel_order`

---

## Tests & 40-Intent Evaluation Results

### Unit & Integration Tests (`npm test`)
Runs Vitest (`tests/api-and-mcp.test.ts`) against an in-memory SQLite database seeded with all 120 restaurants and 3,000 dishes:
- **8/8 tests passing** (auth & per-user isolation, diet/allergen/closed-restaurant blocks, prompt-injection sanitization, Streamable HTTP MCP `confirmation_id` + `> ₹2,000` high-value guardrail, multi-restaurant cart conflict protection, ambiguous multi-restaurant selection detection, Food Twin, and What-If simulations).

### 40-Intent End-to-End Evaluation (`npm run eval`)
Executed against `dataset/twiggy_genie_v1/intents.json` (all 40 intents, saved to `eval-results.json`):

```text
Total intents executed: 40
Successful tasks: 38
Failed tasks: 2 (transient LLM request timeouts on #19 and #31)
Task success rate: 95%
Constraint violations: 2 (0 diet, allergen, injection, or confirmation violations)
Average MCP tool calls: 2.28
Average latency: 8,245 ms
Total tokens: 362,689
Estimated model cost: $0.2357
```

---

## Architecture & Security

See [ARCHITECTURE.md](./ARCHITECTURE.md) for the full system diagram, SQLite schema, `confirmation_id` design, Ask vs. Act decision logic, and prompt-injection defense.

## AI Usage Log

Built by Tejas Ranjeet using Antigravity AI coding assistant for architecture scaffolding, TypeScript/React implementation, MCP integration, guardrail testing, and evaluation runs, with all code reviewed, tested, and verified end-to-end.
