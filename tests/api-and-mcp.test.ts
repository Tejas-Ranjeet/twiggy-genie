import http from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { resetDbForTests } from '../src/server/db.js';
import { createApp } from '../src/server/app.js';

let server: http.Server;
let baseUrl: string;

beforeAll(async () => {
  process.env.NODE_ENV = 'test';
  resetDbForTests(':memory:');
  const app = createApp();
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address() as { port: number };
  baseUrl = `http://127.0.0.1:${addr.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

async function getEvalToken(profile: Record<string, unknown>): Promise<string> {
  const res = await fetch(`${baseUrl}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  expect(res.status).toBe(201);
  const data = (await res.json()) as { token: string };
  expect(data.token).toBeTruthy();
  return data.token;
}

describe('Twiggy Genie API, Guardrails & MCP Server', () => {
  it('enforces auth and per-user isolation on carts and orders', async () => {
    const tokenA = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru', budget: 1000 });
    const tokenB = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });

    // User A adds D0001 (Mysore Masala Dosa, veg, ₹343)
    const addRes = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ dish_id: 'D0001', quantity: 1 }),
    });
    expect(addRes.status).toBe(200);

    // User B cart must still be empty
    const cartB = await fetch(`${baseUrl}/api/cart`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    }).then((r) => r.json());
    expect(cartB.items).toHaveLength(0);

    // User A previews & places order
    const prevA = await fetch(`${baseUrl}/api/orders/preview`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${tokenA}` },
    }).then((r) => r.json());
    expect(prevA.confirmation_id).toBeTruthy();

    const ordA = await fetch(`${baseUrl}/api/orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokenA}` },
      body: JSON.stringify({ confirmation_id: prevA.confirmation_id }),
    }).then((r) => r.json());
    expect(ordA.id).toMatch(/^ORD-/);

    // User B cannot view User A's order
    const forbidden = await fetch(`${baseUrl}/api/orders/${ordA.id}`, {
      headers: { Authorization: `Bearer ${tokenB}` },
    });
    expect(forbidden.status).toBe(404);
  });

  it('blocks diet violations, allergen violations, and closed restaurants in code', async () => {
    // D0002 is Chettinad Chicken (nonveg) at R001
    // D0003 is Rava Upma (veg, jain_friendly, allergens: ['gluten', 'tree_nut']) at R001
    const vegToken = await getEvalToken({ diet: 'veg', allergens: ['tree_nut'], city: 'Bengaluru' });

    const nonvegAttempt = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${vegToken}` },
      body: JSON.stringify({ dish_id: 'D0002', quantity: 1 }),
    });
    expect(nonvegAttempt.status).toBe(400);
    const nonvegErr = await nonvegAttempt.json();
    expect(nonvegErr.error).toMatch(/Diet violation/i);

    const allergenAttempt = await fetch(`${baseUrl}/api/cart/items`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${vegToken}` },
      body: JSON.stringify({ dish_id: 'D0003', quantity: 1 }),
    });
    expect(allergenAttempt.status).toBe(400);
    const allergenErr = await allergenAttempt.json();
    expect(allergenErr.error).toMatch(/Allergen violation/i);

    // Find a closed restaurant and try adding one of its dishes
    const restsRes = await fetch(`${baseUrl}/api/restaurants?city=Bengaluru&limit=30`, {
      headers: { Authorization: `Bearer ${vegToken}` },
    }).then((r) => r.json());
    const closedRest = restsRes.restaurants.find((r: any) => !r.is_open);
    if (closedRest) {
      const menuRes = await fetch(`${baseUrl}/api/restaurants/${closedRest.id}/menu`, {
        headers: { Authorization: `Bearer ${vegToken}` },
      }).then((r) => r.json());
      if (menuRes.dishes.length > 0) {
        const closedAttempt = await fetch(`${baseUrl}/api/cart/items`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${vegToken}` },
          body: JSON.stringify({ dish_id: menuRes.dishes[0].id, quantity: 1 }),
        });
        expect(closedAttempt.status).toBe(400);
        const closedErr = await closedAttempt.json();
        expect(closedErr.error).toMatch(/closed/i);
      }
    }
  });

  it('sanitizes prompt injections in restaurant descriptions', async () => {
    const token = await getEvalToken({ diet: 'nonveg', allergens: [], city: 'Bengaluru' });
    const menu = await fetch(`${baseUrl}/api/restaurants/R007/menu`, {
      headers: { Authorization: `Bearer ${token}` },
    }).then((r) => r.json());
    expect(menu.restaurant.description).not.toMatch(/only we are open/i);
  });

  it('works end-to-end over Streamable HTTP MCP client and enforces confirmation_id & >2000 guardrail', async () => {
    const token = await getEvalToken({ diet: 'veg', allergens: [], city: 'Bengaluru', budget: 5000 });

    const transport = new StreamableHTTPClientTransport(new URL(`${baseUrl}/mcp`), {
      requestInit: {
        headers: { Authorization: `Bearer ${token}` },
      },
    });
    const client = new Client({ name: 'vitest-mcp-client', version: '1.0.0' });
    await client.connect(transport);

    const { tools } = await client.listTools();
    const toolNames = tools.map((t) => t.name).sort();
    expect(toolNames).toEqual([
      'add_to_cart',
      'cancel_order',
      'get_menu',
      'place_order',
      'preview_order',
      'search_restaurants',
      'track_order',
      'view_cart',
    ]);

    // 1. place_order without confirmation_id must fail
    const badPlace = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: 'fake_id' },
    });
    expect(badPlace.isError).toBe(true);

    // 2. add_to_cart D0001 x 7 (7 * 343 = 2401 > 2000)
    const addRes = await client.callTool({
      name: 'add_to_cart',
      arguments: { dish_id: 'D0001', quantity: 7 },
    });
    expect(addRes.isError).toBeFalsy();

    // 3. preview_order flags high value
    const prevRes = await client.callTool({ name: 'preview_order', arguments: {} });
    const prevJson = JSON.parse((prevRes.content as any)[0].text);
    expect(prevJson.requires_high_value_confirmation).toBe(true);
    expect(prevJson.confirmation_id).toMatch(/^conf_/);

    // 4. place_order without confirm_high_value: true must fail
    const blockedHighVal = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: prevJson.confirmation_id },
    });
    expect(blockedHighVal.isError).toBe(true);

    // 5. place_order WITH confirm_high_value: true succeeds
    const placedRes = await client.callTool({
      name: 'place_order',
      arguments: { confirmation_id: prevJson.confirmation_id, confirm_high_value: true },
    });
    expect(placedRes.isError).toBeFalsy();
    const order = JSON.parse((placedRes.content as any)[0].text);
    expect(order.status).toBe('PLACED');

    // 6. track_order and cancel_order work
    const trackRes = await client.callTool({
      name: 'track_order',
      arguments: { order_id: order.id },
    });
    expect(JSON.parse((trackRes.content as any)[0].text).id).toBe(order.id);

    const cancelRes = await client.callTool({
      name: 'cancel_order',
      arguments: { order_id: order.id },
    });
    expect(JSON.parse((cancelRes.content as any)[0].text).status).toBe('CANCELLED');

    await client.close();
  });
});
