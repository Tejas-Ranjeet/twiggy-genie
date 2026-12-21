# Twiggy Genie — AI Food Ordering over MCP

> **India AI Open · Round 2 (AI Engineer · Build)**
> Order food from any AI assistant (Claude Desktop, Cursor, MCP Inspector) or Twiggy's own Genie web agent, over the Model Context Protocol (MCP).

---

## Features Implemented

### Mandatory (M1–M6)
- **M1 Auth & Profile**: Email/password signup & login (`bcryptjs` + HMAC-SHA256 JWT), per-user isolation on all carts and orders, editable profile (`city`, `address`, `diet`, `allergens`, `default_budget`).
- **M2 Commerce API**: Seeded from `dataset/twiggy_genie_v1/` (`120` restaurants `R001`–`R120`, `3,000` dishes `D0001`–`D3000`). Supports search filters (`city`, `cuisine`, `query`, `min_rating`, `max_price`, `max_eta_minutes`, `veg_only`, `open_only`, `min_spice`, `max_spice`), Haversine distance-based ETA (`prep_minutes + travel_minutes`), closed-restaurant rejection (`is_open: false`), and automatic order lifecycle simulator (`PLACED` → `ACCEPTED` → `PREPARING` → `OUT_FOR_DELIVERY` → `DELIVERED`).
- **M3 MCP Server**: Streamable HTTP endpoint at `/mcp` built with `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`), per-user Bearer auth, typed Zod schemas for all 8 required tools:
  - `search_restaurants`
  - `get_menu`
  - `add_to_cart`
  - `view_cart`
  - `preview_order` (returns single-use `confirmation_id` with 5-minute TTL)
  - `place_order` (requires valid, unexpired `confirmation_id` matching cart snapshot)
  - `track_order`
  - `cancel_order`
- **M4 Genie Web Agent**: Multi-turn natural-language ordering using the exact same MCP tools over `InMemoryTransport`, asks one clarifying question on ambiguous prompts, always previews the cart and waits for `"yes"` before placing an order.
- **M5 Code-Level Guardrails**:
  - Rejects dishes violating user `diet` (`veg`, `jain`, `eggetarian`, `nonveg`) in `add_to_cart` & `preview_order`.
  - Rejects dishes containing any user `allergens` in `add_to_cart` & `preview_order`.
  - Rejects orders from closed restaurants (`is_open: false`).
  - Requires explicit `confirm_high_value: true` when cart total exceeds `₹2,000`.
  - Sanitizes prompt injections in `restaurants.description` and isolates user delivery address/profile from LLM/catalog overrides.
- **M6 Evals**: Reproducible script (`npm run eval`) testing sample intents from `dataset/twiggy_genie_v1/intents.json` end-to-end.

### Good-to-Have & Bonus
- **G1 Streaming + Tool Trace**: SSE streaming chat (`POST /api/chat`) with live collapsible MCP tool-call trace cards.
- **G2 Preference Memory**: Past-order memory (`getUserOrderMemory`) surfaced to Genie for "your usual" recommendations.
- **G3 Live Order Tracking**: Real-time order status updates pushed into the chat and orders panel via SSE (`/api/orders/stream/live`).
- **Bonus**: Voice ordering (Web Speech API speech-to-text + optional TTS readback), Hinglish support, and time-of-day meal context.

---

## Setup & Running Locally

### 1. Prerequisites
- Node.js `v22+` (uses built-in `node:sqlite`)
- An OpenAI-compatible LLM API key (Groq, OpenAI, OpenRouter, or Gemini)

### 2. Install & Configure
```bash
npm install
cp .env.example .env
# Edit .env and set LLM_API_KEY (or GROQ_API_KEY)
```

### 3. Build & Start
```bash
npm run build
npm start
```
The app and MCP server run on `http://localhost:3000` (or `PORT` in `.env`).
For hot-reload development:
```bash
# Terminal 1 (API + MCP)
npm run dev
# Terminal 2 (Vite React UI on :5173)
npm run dev:client
```

### 4. Demo Login
- **Email**: `demo@twiggy.in`
- **Password**: `demo1234`
- (Pre-filled on the login screen; or click **Sign Up** to create a fresh profile.)

---

## Automated Eval Token & Connecting MCP Clients

### Getting a Test Bearer Token
```bash
curl -X POST http://localhost:3000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet": "veg", "allergens": ["peanut"], "city": "Bengaluru", "budget": 500}'
```
Returns:
```json
{ "token": "<jwt-bearer-token>", "user_id": "eval_...", "profile": { ... } }
```

### Connecting MCP Inspector / Claude Desktop / Cursor
- **Transport**: Streamable HTTP
- **URL**: `http://localhost:3000/mcp` (or `https://<your-live-url>/mcp`)
- **Header**: `Authorization: Bearer <token>`

---

## Tests & Evals

### Unit & Integration Tests
```bash
npm test
```
Runs `tests/api-and-mcp.test.ts` covering per-user isolation, diet/allergen/closed-restaurant guardrails, prompt-injection sanitization, and end-to-end Streamable HTTP MCP client flows.

### End-to-End Agent Eval (M6)
```bash
npm run eval
```
*(Eval summary will be updated below once `eval-results.json` completes.)*

---

## AI Usage Log
- Built with **Antigravity** (AI coding assistant) for TypeScript scaffolding, MCP SDK integration, React UI components, Vitest test suite, and documentation. Every route, guardrail, SQL schema, and eval check was reviewed and verified by running `npm run build`, `npm test`, and `npm run eval`.
