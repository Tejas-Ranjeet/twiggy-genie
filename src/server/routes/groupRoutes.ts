import crypto from 'node:crypto';
import { Router } from 'express';
import { getDb } from '../db.js';
import { AuthenticatedRequest, requireAuth } from '../auth.js';
import { addToCart, viewCart } from '../services/commerce.js';

export const groupRouter = Router();

interface GroupItem {
  added_by: string;
  dish_id: string;
  dish_name: string;
  unit_price: number;
  quantity: number;
  veg_type: string;
}

interface GroupRow {
  code: string;
  host_user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  items_json: string;
  created_at: string;
}

// Create a shareable group order (host)
groupRouter.post('/groups', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const db = getDb();
  const cart = viewCart(user);

  let restaurantId =
    typeof req.body?.restaurant_id === 'string' && req.body.restaurant_id.trim()
      ? req.body.restaurant_id.trim()
      : cart.restaurant_id;

  if (!restaurantId) {
    const firstOpen = db
      .prepare('SELECT id FROM restaurants WHERE is_open = 1 AND LOWER(city) = LOWER(?) ORDER BY rating DESC LIMIT 1')
      .get(user.city) as { id: string } | undefined;
    restaurantId = firstOpen?.id || 'R001';
  }

  const rest = db
    .prepare('SELECT id, name, is_open FROM restaurants WHERE id = ?')
    .get(restaurantId) as { id: string; name: string; is_open: number } | undefined;

  if (!rest) {
    res.status(404).json({ error: 'Restaurant not found' });
    return;
  }

  const initialItems: GroupItem[] = cart.restaurant_id === rest.id
    ? cart.items.map((i) => ({
        added_by: user.name,
        dish_id: i.dish_id,
        dish_name: i.dish_name,
        unit_price: i.unit_price,
        quantity: i.quantity,
        veg_type: i.veg_type,
      }))
    : [];

  const code = crypto.randomBytes(3).toString('hex').toUpperCase();
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO group_orders (code, host_user_id, restaurant_id, restaurant_name, items_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(code, user.id, rest.id, rest.name, JSON.stringify(initialItems), now);

  res.status(201).json({
    code,
    restaurant_id: rest.id,
    restaurant_name: rest.name,
    items: initialItems,
    share_path: `/group/${code}`,
  });
});

// Public view for friends opening the shared link
groupRouter.get('/groups/:code', (req, res) => {
  const code = String(req.params.code).toUpperCase();
  const db = getDb();
  const row = db.prepare('SELECT * FROM group_orders WHERE code = ?').get(code) as
    | GroupRow
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group order not found' });
    return;
  }

  const dishes = db
    .prepare('SELECT id, name, veg_type, jain_friendly, spice_level, allergens, price, rating FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC LIMIT 20')
    .all(row.restaurant_id) as any[];

  const items: GroupItem[] = JSON.parse(row.items_json || '[]');
  const subtotal = items.reduce((s, i) => s + i.unit_price * i.quantity, 0);

  res.json({
    code: row.code,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    items,
    subtotal,
    menu: dishes.map((d) => ({
      ...d,
      jain_friendly: Boolean(d.jain_friendly),
      allergens: JSON.parse(d.allergens || '[]'),
    })),
  });
});

// Public endpoint: friend adds an item to the shared group order
groupRouter.post('/groups/:code/items', (req, res) => {
  const code = String(req.params.code).toUpperCase();
  const addedBy = typeof req.body?.added_by === 'string' && req.body.added_by.trim()
    ? req.body.added_by.trim().slice(0, 40)
    : 'Friend';
  const dishId = typeof req.body?.dish_id === 'string' ? req.body.dish_id.trim() : '';
  const quantity = Number(req.body?.quantity ?? 1);

  if (!dishId || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    res.status(400).json({ error: 'Valid dish_id and quantity (1-20) are required' });
    return;
  }

  const db = getDb();
  const row = db.prepare('SELECT * FROM group_orders WHERE code = ?').get(code) as
    | GroupRow
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group order not found' });
    return;
  }

  const dish = db
    .prepare('SELECT id, name, price, veg_type, restaurant_id FROM dishes WHERE id = ?')
    .get(dishId) as { id: string; name: string; price: number; veg_type: string; restaurant_id: string } | undefined;

  if (!dish || dish.restaurant_id !== row.restaurant_id) {
    res.status(400).json({ error: 'Dish does not belong to this group restaurant' });
    return;
  }

  const items: GroupItem[] = JSON.parse(row.items_json || '[]');
  const existing = items.find((i) => i.dish_id === dish.id && i.added_by.toLowerCase() === addedBy.toLowerCase());
  if (existing) {
    existing.quantity += quantity;
  } else {
    items.push({
      added_by: addedBy,
      dish_id: dish.id,
      dish_name: dish.name,
      unit_price: dish.price,
      quantity,
      veg_type: dish.veg_type,
    });
  }

  db.prepare('UPDATE group_orders SET items_json = ? WHERE code = ?').run(JSON.stringify(items), code);
  const subtotal = items.reduce((s, i) => s + i.unit_price * i.quantity, 0);
  res.json({ code, items, subtotal });
});

// Host syncs group items into their own cart (enforcing host diet/allergen guardrails)
groupRouter.post('/groups/:code/sync', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const code = String(req.params.code).toUpperCase();
  const db = getDb();
  const row = db.prepare('SELECT * FROM group_orders WHERE code = ?').get(code) as
    | GroupRow
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Group order not found' });
    return;
  }

  const items: GroupItem[] = JSON.parse(row.items_json || '[]');
  const skipped: { dish_name: string; reason: string }[] = [];
  for (const item of items) {
    try {
      addToCart(user, item.dish_id, item.quantity);
    } catch (err: any) {
      skipped.push({ dish_name: item.dish_name, reason: err.message });
    }
  }

  res.json({ cart: viewCart(user), skipped });
});
