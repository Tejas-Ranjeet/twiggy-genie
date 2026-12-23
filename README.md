# Twiggy Genie — AI Food Ordering over MCP

Order food from any MCP-capable AI assistant (**Claude Desktop**, **Cursor**, **MCP Inspector**) or from **Genie**, Twiggy's built-in conversational AI web app — backed by a deterministic SQLite commerce API, server-side `confirmation_id` enforcement, and code-level safety guardrails.

---

## Live Demo & Repository

- **GitHub Repository:** https://github.com/Tejas-Ranjeet/twiggy-genie
- **Demo Account:** `demo@twiggy.in` / `demo1234` (City: `Bengaluru`, Diet: `veg`, Allergens: `peanut`, Default Budget: `₹500`)

---

## Core & Bonus Features Status

| Requirement | Status | Implementation |
| --- | --- | --- |
| **M1** Auth & Profile (`veg`, `nonveg`, `jain`, `eggetarian`, allergens, budget, address) | Complete | `src/server/auth.ts`, `src/server/routes/authRoutes.ts`, `POST /api/eval/token` |
| **M2** Commerce API (filters, Haversine + prep ETA, menus, cart, order simulator) | Complete | `src/server/services/commerce.ts`, `src/server/routes/commerceRoutes.ts`, `src/server/utils/geo.ts` |
| **M3** Remote MCP Server (`/mcp`, Streamable HTTP, 8 typed tools, Bearer auth) | Complete | `src/server/mcp/http.ts`, `src/server/mcp/tools.ts` |
| **M4** Genie Agent (multi-turn edits, clarifying questions, ambiguous-restaurant guard) | Complete | `src/server/agent/genie.ts` |
| **M5** Guardrails in Code (diet, allergens, `> ₹2,000` re-confirm, prompt-injection sanitization, cart conflict) | Complete | `src/server/services/guardrails.ts`, `src/server/services/commerce.ts`, `src/server/agent/genie.ts` |
| **M6** End-to-End Evaluation Script (40 official sample intents) | Complete | `src/eval/run-eval.ts`, `eval-results.json` |
| **G1** Streaming Chat & Live Tool-Call Trace (SSE) | Complete | `src/server/routes/chatRoutes.ts`, `src/client/App.tsx` |
| **G2** Preference Memory from Past Orders | Complete | `getUserOrderMemory` in `src/server/services/commerce.ts` |
| **G3** Live Order Tracking in Chat & Orders Panel (SSE) | Complete | `GET /api/orders/stream/live`, `scheduleOrderLifecycle` |
| **Bonus** Voice Ordering (STT/TTS), Hinglish, Group Ordering (`/group/:code`), Time-of-Day Context | Complete | `src/server/routes/groupRoutes.ts`, `src/client/App.tsx` |

---

## Quick Start

### 1. Prerequisites
- **Node.js 22+** (uses built-in `node:sqlite`)
- An OpenAI-compatible tool-calling API key (`LLM_API_KEY` for Gemini or Groq)

### 2. Environment Setup
Copy `.env.example` to `.env` and fill in your key:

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

### 3. Install, Seed, Build & Run

```bash
npm install
npm run db:seed
npm run build
npm start
```

The app runs at `http://localhost:3000` and the remote Streamable HTTP MCP server runs at `http://localhost:3000/mcp`.

---

## Automated Testing & Evaluation Contract

### Test Token Endpoint (`POST /api/eval/token`)
Creates a fresh isolated user with the requested profile and returns a Bearer JWT usable on both REST endpoints and `/mcp`:

```bash
curl -X POST http://localhost:3000/api/eval/token \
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
   - **URL:** `http://localhost:3000/mcp` (or your deployed HTTPS URL `/mcp`)
   - **Header:** `Authorization: Bearer <token>`
3. Exposed tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`.

---

## Unit Tests & 40-Intent Evaluation Results

### Unit & Integration Tests (`npm test`)
Runs Vitest (`tests/api-and-mcp.test.ts`) against an in-memory SQLite database seeded with all 120 restaurants and 3,000 dishes:
- **6/6 tests passing** (auth & per-user isolation, diet/allergen/closed-restaurant blocks, prompt-injection sanitization, Streamable HTTP MCP `confirmation_id` + `> ₹2,000` high-value guardrail, multi-restaurant cart conflict protection, and ambiguous multi-restaurant selection detection).

### 40-Intent End-to-End Evaluation (`npm run eval`)
Executed against the official `dataset/twiggy_genie_v1/intents.json` (all 40 intents, saved to `eval-results.json`):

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
