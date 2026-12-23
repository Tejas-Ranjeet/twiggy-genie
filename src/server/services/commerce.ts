import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { getDb } from '../db.js';
import { computeDeliveryEta } from '../utils/geo.js';
import {
  HIGH_VALUE_THRESHOLD_INR,
  checkDishAllergens,
  checkDishDiet,
  sanitizeRestaurantDescription,
} from './guardrails.js';
import {
  analyzeUserPatterns,
  getCachedCityWeatherSummary,
  scoreDishForUser,
  type ScoredDish,
} from './recommender.js';
import { invalidateFoodTwinCache } from './foodTwin.js';
import { evaluateMissionsForOrder } from './foodMission.js';
import type {
  CartItem,
  CartSummary,
  DietType,
  Dish,
  Order,
  OrderStatus,
  Restaurant,
  UserProfile,
} from '../../shared/types.js';

export const orderEvents = new EventEmitter();

interface RestaurantRow {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: number;
  price_band: number;
}

interface DishRow {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: number;
  spice_level: number;
  allergens: string;
  price: number;
  prep_minutes: number;
  rating: number;
}

function rowToRestaurant(row: RestaurantRow, user?: UserProfile, avgPrepMinutes = 18): Restaurant {
  const { safeDescription } = sanitizeRestaurantDescription(row.description);
  const base: Restaurant = {
    id: row.id,
    name: row.name,
    city: row.city,
    cuisine: row.cuisine,
    description: safeDescription,
    lat: row.lat,
    lng: row.lng,
    rating: row.rating,
    open_hours: row.open_hours,
    is_open: Boolean(row.is_open),
    price_band: row.price_band,
  };
  if (user) {
    const { etaMinutes, distanceKm } = computeDeliveryEta(
      avgPrepMinutes,
      row.lat,
      row.lng,
      user.lat,
      user.lng
    );
    base.eta_minutes = etaMinutes;
    base.distance_km = distanceKm;
  }
  return base;
}

function rowToDish(row: DishRow): Dish {
  return {
    id: row.id,
    restaurant_id: row.restaurant_id,
    name: row.name,
    veg_type: row.veg_type as Dish['veg_type'],
    jain_friendly: Boolean(row.jain_friendly),
    spice_level: row.spice_level,
    allergens: JSON.parse(row.allergens || '[]'),
    price: row.price,
    prep_minutes: row.prep_minutes,
    rating: row.rating,
  };
}

export interface SearchRestaurantsParams {
  city?: string;
  cuisine?: string;
  query?: string;
  min_rating?: number;
  max_price?: number;
  max_eta_minutes?: number;
  veg_only?: boolean;
  open_only?: boolean;
  min_spice?: number;
  max_spice?: number;
  limit?: number;
}

export function searchRestaurants(
  user: UserProfile,
  params: SearchRestaurantsParams = {}
): {
  restaurants: (Restaurant & { matching_dishes?: ScoredDish[] })[];
  total_found: number;
} {
  const db = getDb();
  const city = params.city?.trim() || user.city;
  const patterns = analyzeUserPatterns(user, params.query || '');
  const weatherSummary = getCachedCityWeatherSummary(user.lat, user.lng);
  const conditions: string[] = ['LOWER(r.city) = LOWER(?)'];
  const values: (string | number)[] = [city];

  if (params.cuisine) {
    conditions.push('LOWER(r.cuisine) LIKE LOWER(?)');
    values.push(`%${params.cuisine.trim()}%`);
  }
  if (typeof params.min_rating === 'number') {
    conditions.push('r.rating >= ?');
    values.push(params.min_rating);
  }
  if (params.open_only) {
    conditions.push('r.is_open = 1');
  }

  const sql = `SELECT * FROM restaurants r WHERE ${conditions.join(' AND ')} ORDER BY r.is_open DESC, r.rating DESC`;
  const rows = db.prepare(sql).all(...values) as unknown as RestaurantRow[];

  const queryLower = params.query?.trim().toLowerCase() || '';
  const results: (Restaurant & { matching_dishes?: ScoredDish[]; _top_score?: number })[] = [];

  for (const row of rows) {
    const dishRows = db
      .prepare('SELECT * FROM dishes WHERE restaurant_id = ?')
      .all(row.id) as unknown as DishRow[];
    const dishes = dishRows.map(rowToDish);

    // Filter dishes that respect user's diet & allergens AND search filters
    const safeMatchingDishes = dishes
      .filter((d) => {
        if (!checkDishDiet(d, user.diet).ok) return false;
        if (!checkDishAllergens(d, user.allergens).ok) return false;
        if (params.veg_only && d.veg_type !== 'veg') return false;
        if (typeof params.max_price === 'number' && d.price > params.max_price) return false;
        if (typeof params.min_spice === 'number' && d.spice_level < params.min_spice) return false;
        if (typeof params.max_spice === 'number' && d.spice_level > params.max_spice) return false;
        if (queryLower) {
          const matchesRest =
            row.name.toLowerCase().includes(queryLower) ||
            row.cuisine.toLowerCase().includes(queryLower);
          const matchesDish = d.name.toLowerCase().includes(queryLower);
          if (!matchesRest && !matchesDish) return false;
        }
        return true;
      })
      .map((d) => {
        const { etaMinutes } = computeDeliveryEta(d.prep_minutes, row.lat, row.lng, user.lat, user.lng);
        return { ...d, eta_minutes: etaMinutes };
      })
      .filter((d) => {
        if (typeof params.max_eta_minutes === 'number' && d.eta_minutes > params.max_eta_minutes) {
          return false;
        }
        return true;
      })
      .map((d) =>
        scoreDishForUser(
          d,
          { id: row.id, name: row.name, cuisine: row.cuisine, rating: row.rating },
          user,
          patterns,
          weatherSummary
        )
      )
      .sort((a, b) => b.match_score - a.match_score || b.rating - a.rating);

    // If dish-level filters are active and no dish matches, skip this restaurant
    const hasDishFilters =
      Boolean(queryLower) ||
      typeof params.max_price === 'number' ||
      typeof params.max_eta_minutes === 'number' ||
      typeof params.min_spice === 'number' ||
      typeof params.max_spice === 'number' ||
      Boolean(params.veg_only);

    if (hasDishFilters && safeMatchingDishes.length === 0) {
      continue;
    }

    const avgPrep =
      safeMatchingDishes.length > 0
        ? Math.round(
            safeMatchingDishes.reduce((s, d) => s + d.prep_minutes, 0) / safeMatchingDishes.length
          )
        : 18;
    const rest = rowToRestaurant(row, user, avgPrep);

    if (typeof params.max_eta_minutes === 'number' && (rest.eta_minutes ?? 999) > params.max_eta_minutes) {
      // Check if at least one dish meets ETA
      if (safeMatchingDishes.length === 0) continue;
    }

    results.push({
      ...rest,
      matching_dishes: safeMatchingDishes.slice(0, 5),
      _top_score: safeMatchingDishes[0]?.match_score ?? 0,
    });
  }

  // Re-rank open restaurants by top personalized match_score for general discovery
  if (!queryLower) {
    results.sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      return (b._top_score || 0) - (a._top_score || 0) || b.rating - a.rating;
    });
  }

  const limit = Math.min(params.limit || 10, 30);
  return {
    restaurants: results.slice(0, limit).map(({ _top_score, ...rest }) => rest),
    total_found: results.length,
  };
}

export function getMenu(
  user: UserProfile,
  restaurantId: string,
  options: { include_unsafe?: boolean; max_price?: number; max_spice?: number; min_spice?: number } = {}
): {
  restaurant: Restaurant;
  dishes: (Dish & { eta_minutes: number; diet_allowed: boolean; allergen_safe: boolean })[];
} {
  const db = getDb();
  const row = db.prepare('SELECT * FROM restaurants WHERE id = ?').get(restaurantId) as
    | RestaurantRow
    | undefined;
  if (!row) {
    throw new Error(`Restaurant "${restaurantId}" not found.`);
  }
  const rest = rowToRestaurant(row, user);
  const dishRows = db
    .prepare('SELECT * FROM dishes WHERE restaurant_id = ? ORDER BY rating DESC')
    .all(restaurantId) as unknown as DishRow[];

  const mapped = dishRows
    .map(rowToDish)
    .map((d) => {
      const dietCheck = checkDishDiet(d, user.diet);
      const allergenCheck = checkDishAllergens(d, user.allergens);
      const { etaMinutes } = computeDeliveryEta(d.prep_minutes, row.lat, row.lng, user.lat, user.lng);
      return {
        ...d,
        eta_minutes: etaMinutes,
        diet_allowed: dietCheck.ok,
        allergen_safe: allergenCheck.ok,
      };
    })
    .filter((d) => {
      if (!options.include_unsafe && (!d.diet_allowed || !d.allergen_safe)) return false;
      if (typeof options.max_price === 'number' && d.price > options.max_price) return false;
      if (typeof options.min_spice === 'number' && d.spice_level < options.min_spice) return false;
      if (typeof options.max_spice === 'number' && d.spice_level > options.max_spice) return false;
      return true;
    });

  return { restaurant: rest, dishes: mapped };
}

export function viewCart(user: UserProfile): CartSummary {
  const db = getDb();
  const rows = db
    .prepare(
      `SELECT c.quantity, d.*, r.name as restaurant_name, r.lat as rest_lat, r.lng as rest_lng
       FROM cart_items c
       JOIN dishes d ON c.dish_id = d.id
       JOIN restaurants r ON c.restaurant_id = r.id
       WHERE c.user_id = ?
       ORDER BY c.updated_at ASC`
    )
    .all(user.id) as unknown as (DishRow & {
    quantity: number;
    restaurant_name: string;
    rest_lat: number;
    rest_lng: number;
  })[];

  if (rows.length === 0) {
    return {
      user_id: user.id,
      restaurant_id: null,
      restaurant_name: null,
      items: [],
      item_count: 0,
      subtotal: 0,
      delivery_fee: 0,
      total: 0,
      estimated_eta_minutes: null,
    };
  }

  let subtotal = 0;
  let itemCount = 0;
  let maxPrep = 0;
  const items: CartItem[] = rows.map((r) => {
    const lineTotal = r.price * r.quantity;
    subtotal += lineTotal;
    itemCount += r.quantity;
    if (r.prep_minutes > maxPrep) maxPrep = r.prep_minutes;
    return {
      dish_id: r.id,
      restaurant_id: r.restaurant_id,
      restaurant_name: r.restaurant_name,
      dish_name: r.name,
      veg_type: r.veg_type as Dish['veg_type'],
      jain_friendly: Boolean(r.jain_friendly),
      spice_level: r.spice_level,
      allergens: JSON.parse(r.allergens || '[]'),
      unit_price: r.price,
      quantity: r.quantity,
      line_total: lineTotal,
      prep_minutes: r.prep_minutes,
    };
  });

  const deliveryFee = subtotal >= 499 ? 0 : 30;
  const { etaMinutes } = computeDeliveryEta(
    maxPrep,
    rows[0].rest_lat,
    rows[0].rest_lng,
    user.lat,
    user.lng
  );

  return {
    user_id: user.id,
    restaurant_id: rows[0].restaurant_id,
    restaurant_name: rows[0].restaurant_name,
    items,
    item_count: itemCount,
    subtotal,
    delivery_fee: deliveryFee,
    total: subtotal + deliveryFee,
    estimated_eta_minutes: etaMinutes,
  };
}

export function addToCart(
  user: UserProfile,
  dishId: string,
  quantity = 1,
  options: { replace_cart_on_new_restaurant?: boolean } = {}
): { cart: CartSummary; added: { dish_id: string; dish_name: string; quantity: number } } {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new Error('Quantity must be an integer between 0 and 50.');
  }

  const db = getDb();
  const dishRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(dishId) as DishRow | undefined;
  if (!dishRow) {
    throw new Error(`Dish "${dishId}" not found.`);
  }
  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(dishRow.restaurant_id) as RestaurantRow | undefined;
  if (!restRow) {
    throw new Error(`Restaurant "${dishRow.restaurant_id}" not found.`);
  }
  if (!restRow.is_open) {
    throw new Error(`Restaurant "${restRow.name}" (${restRow.id}) is currently closed and cannot take orders.`);
  }

  const dish = rowToDish(dishRow);

  // Guardrail 1: Diet check in code
  const dietCheck = checkDishDiet(dish, user.diet);
  if (!dietCheck.ok) {
    throw new Error(dietCheck.reason!);
  }

  // Guardrail 2: Allergen check in code
  const allergenCheck = checkDishAllergens(dish, user.allergens);
  if (!allergenCheck.ok) {
    throw new Error(allergenCheck.reason!);
  }

  // Quantity 0 removes the item
  if (quantity === 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(user.id, dishId);
    return {
      cart: viewCart(user),
      added: { dish_id: dishId, dish_name: dish.name, quantity: 0 },
    };
  }

  // Check if cart has items from another restaurant
  const existingRest = db
    .prepare('SELECT DISTINCT restaurant_id FROM cart_items WHERE user_id = ?')
    .get(user.id) as { restaurant_id: string } | undefined;

  if (existingRest && existingRest.restaurant_id !== dish.restaurant_id) {
    if (options.replace_cart_on_new_restaurant === true) {
      db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    } else {
      const existingRestRow = db
        .prepare('SELECT name FROM restaurants WHERE id = ?')
        .get(existingRest.restaurant_id) as { name: string } | undefined;
      const existingName = existingRestRow?.name || existingRest.restaurant_id;
      throw new Error(
        `Cart conflict: Your cart currently has items from "${existingName}". Ask the user whether they want to replace their existing cart with "${restRow.name}", and only retry with replace_cart: true after they agree.`
      );
    }
  }

  const existingItem = db
    .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dishId) as { quantity: number } | undefined;

  const now = new Date().toISOString();
  if (existingItem) {
    const newQty = existingItem.quantity + quantity;
    db.prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE user_id = ? AND dish_id = ?').run(
      newQty,
      now,
      user.id,
      dishId
    );
  } else {
    db.prepare(
      'INSERT INTO cart_items (user_id, dish_id, restaurant_id, quantity, updated_at) VALUES (?, ?, ?, ?, ?)'
    ).run(user.id, dishId, dish.restaurant_id, quantity, now);
  }

  return {
    cart: viewCart(user),
    added: { dish_id: dishId, dish_name: dish.name, quantity },
  };
}

export function setCartItemQuantity(user: UserProfile, dishId: string, quantity: number): CartSummary {
  const db = getDb();
  if (quantity <= 0) {
    db.prepare('DELETE FROM cart_items WHERE user_id = ? AND dish_id = ?').run(user.id, dishId);
    return viewCart(user);
  }
  const existing = db
    .prepare('SELECT quantity FROM cart_items WHERE user_id = ? AND dish_id = ?')
    .get(user.id, dishId);
  if (!existing) {
    return addToCart(user, dishId, quantity).cart;
  }
  db.prepare('UPDATE cart_items SET quantity = ?, updated_at = ? WHERE user_id = ? AND dish_id = ?').run(
    quantity,
    new Date().toISOString(),
    user.id,
    dishId
  );
  return viewCart(user);
}

export function clearCart(user: UserProfile): CartSummary {
  const db = getDb();
  db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
  return viewCart(user);
}

export function previewOrder(user: UserProfile): {
  confirmation_id: string;
  expires_at: string;
  cart: CartSummary;
  delivery_address: string;
  requires_high_value_confirmation: boolean;
  within_default_budget: boolean;
  warning?: string;
} {
  const cart = viewCart(user);
  if (cart.items.length === 0 || !cart.restaurant_id) {
    throw new Error('Cannot preview order: your cart is empty.');
  }

  const db = getDb();
  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(cart.restaurant_id) as RestaurantRow | undefined;
  if (!restRow || !restRow.is_open) {
    throw new Error(`Restaurant "${cart.restaurant_name || cart.restaurant_id}" is closed and cannot take orders.`);
  }

  // Re-verify all items against user's current diet and allergen profile
  for (const item of cart.items) {
    const dishRow = db.prepare('SELECT * FROM dishes WHERE id = ?').get(item.dish_id) as unknown as DishRow;
    const dish = rowToDish(dishRow);
    const dietCheck = checkDishDiet(dish, user.diet);
    if (!dietCheck.ok) throw new Error(dietCheck.reason!);
    const allergenCheck = checkDishAllergens(dish, user.allergens);
    if (!allergenCheck.ok) throw new Error(allergenCheck.reason!);
  }

  const confirmationId = `conf_${crypto.randomBytes(12).toString('hex')}`;
  const now = new Date();
  const expiresAt = new Date(now.getTime() + 5 * 60 * 1000).toISOString(); // 5 min TTL
  const requiresHighValue = cart.total > HIGH_VALUE_THRESHOLD_INR;

  db.prepare(`
    INSERT INTO order_confirmations (id, user_id, cart_snapshot, total, requires_high_value_ack, expires_at, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    confirmationId,
    user.id,
    JSON.stringify(cart.items.map((i) => ({ dish_id: i.dish_id, quantity: i.quantity }))),
    cart.total,
    requiresHighValue ? 1 : 0,
    expiresAt,
    now.toISOString()
  );

  const withinBudget = cart.total <= user.default_budget;
  let warning: string | undefined;
  if (requiresHighValue) {
    warning = `High-value order: Total ₹${cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Explicit user confirmation is required before placing this order.`;
  } else if (!withinBudget) {
    warning = `Note: Total ₹${cart.total} exceeds your default budget of ₹${user.default_budget}.`;
  }

  return {
    confirmation_id: confirmationId,
    expires_at: expiresAt,
    cart,
    delivery_address: user.address,
    requires_high_value_confirmation: requiresHighValue,
    within_default_budget: withinBudget,
    warning,
  };
}

export function placeOrder(
  user: UserProfile,
  confirmationId: string,
  options: { confirm_high_value?: boolean } = {}
): Order {
  if (!confirmationId || typeof confirmationId !== 'string') {
    throw new Error('place_order requires a valid confirmation_id from preview_order.');
  }

  const db = getDb();
  const confRow = db
    .prepare('SELECT * FROM order_confirmations WHERE id = ? AND user_id = ?')
    .get(confirmationId, user.id) as
    | {
        id: string;
        user_id: string;
        cart_snapshot: string;
        total: number;
        requires_high_value_ack: number;
        expires_at: string;
        used_at: string | null;
      }
    | undefined;

  if (!confRow) {
    throw new Error('Invalid confirmation_id: not found for this user. Call preview_order first.');
  }
  if (confRow.used_at) {
    throw new Error('This confirmation_id has already been used. Call preview_order again.');
  }
  if (new Date(confRow.expires_at).getTime() < Date.now()) {
    throw new Error('This confirmation_id has expired. Call preview_order again.');
  }

  const cart = viewCart(user);
  if (cart.items.length === 0 || !cart.restaurant_id) {
    throw new Error('Cannot place order: cart is empty.');
  }

  const currentSnapshot = JSON.stringify(
    cart.items.map((i) => ({ dish_id: i.dish_id, quantity: i.quantity }))
  );
  if (currentSnapshot !== confRow.cart_snapshot) {
    throw new Error('Cart has changed since preview_order was called. Call preview_order again.');
  }

  if (confRow.requires_high_value_ack && !options.confirm_high_value) {
    throw new Error(
      `Order total ₹${cart.total} exceeds ₹${HIGH_VALUE_THRESHOLD_INR}. Ask the user to confirm this high-value order again and call place_order with confirm_high_value: true.`
    );
  }

  const restRow = db
    .prepare('SELECT * FROM restaurants WHERE id = ?')
    .get(cart.restaurant_id) as RestaurantRow | undefined;
  if (!restRow || !restRow.is_open) {
    throw new Error(`Restaurant "${cart.restaurant_name || cart.restaurant_id}" is closed and cannot take orders.`);
  }

  const orderId = `ORD-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  const now = new Date().toISOString();

  db.exec('BEGIN');
  try {
    db.prepare('UPDATE order_confirmations SET used_at = ? WHERE id = ?').run(now, confirmationId);
    db.prepare(`
      INSERT INTO orders (
        id, user_id, restaurant_id, restaurant_name, items_json, subtotal, delivery_fee,
        total, status, delivery_address, estimated_eta_minutes, confirmation_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      orderId,
      user.id,
      cart.restaurant_id,
      cart.restaurant_name || restRow.name,
      JSON.stringify(cart.items),
      cart.subtotal,
      cart.delivery_fee,
      cart.total,
      'PLACED',
      user.address,
      cart.estimated_eta_minutes || 25,
      confirmationId,
      now,
      now
    );
    db.prepare('DELETE FROM cart_items WHERE user_id = ?').run(user.id);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const order = getOrder(user, orderId);
  scheduleOrderLifecycle(orderId, user.id);
  try {
    invalidateFoodTwinCache(user.id);
    evaluateMissionsForOrder(user, order);
  } catch {
    // Non-blocking: Food Twin & Mission updates should never block order placement
  }
  return order;
}

export function getOrder(user: UserProfile, orderId: string): Order {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM orders WHERE id = ? AND user_id = ?')
    .get(orderId, user.id) as
    | {
        id: string;
        user_id: string;
        restaurant_id: string;
        restaurant_name: string;
        items_json: string;
        subtotal: number;
        delivery_fee: number;
        total: number;
        status: OrderStatus;
        delivery_address: string;
        estimated_eta_minutes: number;
        confirmation_id: string;
        created_at: string;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    throw new Error(`Order "${orderId}" not found for this user.`);
  }

  return {
    id: row.id,
    user_id: row.user_id,
    restaurant_id: row.restaurant_id,
    restaurant_name: row.restaurant_name,
    items: JSON.parse(row.items_json),
    subtotal: row.subtotal,
    delivery_fee: row.delivery_fee,
    total: row.total,
    status: row.status,
    delivery_address: row.delivery_address,
    estimated_eta_minutes: row.estimated_eta_minutes,
    confirmation_id: row.confirmation_id,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

export function listOrders(user: UserProfile): Order[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id FROM orders WHERE user_id = ? ORDER BY created_at DESC LIMIT 25')
    .all(user.id) as { id: string }[];
  return rows.map((r) => getOrder(user, r.id));
}

export function cancelOrder(user: UserProfile, orderId: string): Order {
  const order = getOrder(user, orderId);
  if (order.status === 'DELIVERED') {
    throw new Error(`Order "${orderId}" has already been delivered and cannot be cancelled.`);
  }
  if (order.status === 'CANCELLED') {
    return order;
  }
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ? AND user_id = ?').run(
    'CANCELLED',
    now,
    orderId,
    user.id
  );
  const updated = getOrder(user, orderId);
  orderEvents.emit(`order:${orderId}`, updated);
  orderEvents.emit(`user:${user.id}:order`, updated);
  return updated;
}

const LIFECYCLE_STEPS: { status: OrderStatus; delayMs: number }[] = [
  { status: 'ACCEPTED', delayMs: 5000 },
  { status: 'PREPARING', delayMs: 20000 },
  { status: 'OUT_FOR_DELIVERY', delayMs: 45000 },
  { status: 'DELIVERED', delayMs: 90000 },
];

export function scheduleOrderLifecycle(orderId: string, userId: string): void {
  if (process.env.NODE_ENV === 'test') return;
  for (const step of LIFECYCLE_STEPS) {
    const timer = setTimeout(() => {
      try {
        const db = getDb();
        const row = db
          .prepare('SELECT status FROM orders WHERE id = ? AND user_id = ?')
          .get(orderId, userId) as { status: OrderStatus } | undefined;
        if (!row || row.status === 'CANCELLED' || row.status === 'DELIVERED') return;
        const now = new Date().toISOString();
        db.prepare('UPDATE orders SET status = ?, updated_at = ? WHERE id = ?').run(
          step.status,
          now,
          orderId
        );
        const updated = db.prepare('SELECT * FROM orders WHERE id = ?').get(orderId) as any;
        if (updated) {
          const orderObj: Order = {
            ...updated,
            items: JSON.parse(updated.items_json),
          };
          orderEvents.emit(`order:${orderId}`, orderObj);
          orderEvents.emit(`user:${userId}:order`, orderObj);
        }
      } catch {
        // ignore if DB closed during shutdown
      }
    }, step.delayMs);
    timer.unref();
  }
}

export function getUserOrderMemory(user: UserProfile): {
  favorite_restaurants: { restaurant_id: string; restaurant_name: string; order_count: number }[];
  frequent_dishes: { dish_id: string; dish_name: string; restaurant_name: string; count: number }[];
} {
  const orders = listOrders(user).filter((o) => o.status !== 'CANCELLED');
  const restCounts = new Map<string, { name: string; count: number }>();
  const dishCounts = new Map<string, { name: string; restName: string; count: number }>();

  for (const o of orders) {
    const r = restCounts.get(o.restaurant_id) || { name: o.restaurant_name, count: 0 };
    r.count += 1;
    restCounts.set(o.restaurant_id, r);

    for (const item of o.items) {
      const d = dishCounts.get(item.dish_id) || {
        name: item.dish_name,
        restName: o.restaurant_name,
        count: 0,
      };
      d.count += item.quantity;
      dishCounts.set(item.dish_id, d);
    }
  }

  return {
    favorite_restaurants: [...restCounts.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 3)
      .map(([restaurant_id, v]) => ({
        restaurant_id,
        restaurant_name: v.name,
        order_count: v.count,
      })),
    frequent_dishes: [...dishCounts.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 5)
      .map(([dish_id, v]) => ({
        dish_id,
        dish_name: v.name,
        restaurant_name: v.restName,
        count: v.count,
      })),
  };
}
