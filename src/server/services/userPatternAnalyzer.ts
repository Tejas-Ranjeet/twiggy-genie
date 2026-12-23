import { getDb } from '../db.js';
import type { CartItem, Order, UserProfile } from '../../shared/types.js';

export interface LearnedPatternSummary {
  total_orders: number;
  cold_start: boolean;
  cuisine_affinities: { cuisine: string; score: number }[];
  preferred_spice: { mean: number; label: string } | null;
  typical_spend: { avg_subtotal: number; min_subtotal: number; max_subtotal: number } | null;
  time_slot_habit: string | null;
  strong_favorites: { restaurant_id: string; restaurant_name: string; order_count: number; affinity: number }[];
  tried_once: { restaurant_id: string; restaurant_name: string }[];
  top_dishes: { dish_id: string; dish_name: string; restaurant_name: string; count: number; affinity: number }[];
  chat_intent_signals: string[];
  prompt_relevance_hint: string | null;
}

const HALF_LIFE_DAYS = 14;
const DECAY_LAMBDA = Math.LN2 / HALF_LIFE_DAYS;

function getTimeSlot(date: Date): 'breakfast' | 'lunch' | 'snack' | 'dinner' {
  const h = date.getHours();
  if (h >= 6 && h < 11) return 'breakfast';
  if (h >= 11 && h < 16) return 'lunch';
  if (h >= 16 && h < 19) return 'snack';
  return 'dinner';
}

function spiceLabel(mean: number): string {
  if (mean <= 1.8) return 'Mild';
  if (mean <= 3.2) return 'Medium';
  return 'Spicy';
}

/**
 * Real-time behavioral & time-decay preference analyzer.
 * Computes recency-weighted cuisine affinities, spice preference mean,
 * spend distribution, time-of-day clustering, and chat keyword signals
 * strictly from actual persisted orders and chat history.
 */
export function analyzeUserPatterns(
  user: UserProfile,
  currentPrompt = ''
): LearnedPatternSummary {
  const db = getDb();
  const nowMs = Date.now();

  const orderRows = db
    .prepare(
      `SELECT id, restaurant_id, restaurant_name, items_json, subtotal, status, created_at
       FROM orders
       WHERE user_id = ? AND status != 'CANCELLED'
       ORDER BY created_at DESC
       LIMIT 50`
    )
    .all(user.id) as {
    id: string;
    restaurant_id: string;
    restaurant_name: string;
    items_json: string;
    subtotal: number;
    status: Order['status'];
    created_at: string;
  }[];

  // Lookup restaurant cuisines for all ordered restaurants
  const restIds = [...new Set(orderRows.map((o) => o.restaurant_id))];
  const cuisineByRest = new Map<string, string>();
  if (restIds.length > 0) {
    const placeholders = restIds.map(() => '?').join(',');
    const restRows = db
      .prepare(`SELECT id, cuisine FROM restaurants WHERE id IN (${placeholders})`)
      .all(...restIds) as { id: string; cuisine: string }[];
    for (const r of restRows) {
      cuisineByRest.set(r.id, r.cuisine);
    }
  }

  // Analyze recent chat user messages for recurring behavioral signals
  const chatRows = db
    .prepare('SELECT messages_json FROM chat_sessions WHERE user_id = ? ORDER BY updated_at DESC LIMIT 10')
    .all(user.id) as { messages_json: string }[];

  const signalCounts = new Map<string, number>();
  const signalMatchers: [string, RegExp][] = [
    ['prefers_spicy', /\b(spicy|teekha|hot|mirchi|masaledar)\b/i],
    ['prefers_mild', /\b(less spicy|mild|kam teekha|light|bland)\b/i],
    ['price_conscious', /\b(cheap|budget|under\s*\d+|affordable|kam\s*paisa)\b/i],
    ['fast_delivery', /\b(fast|quick|jaldi|under\s*\d+\s*min|asap|urgent)\b/i],
    ['sweet_tooth', /\b(sweet|dessert|mithai|gulab|rasmalai|ice cream|cake)\b/i],
    ['hinglish_speaker', /\b(mangao|kar\s*do|chahiye|batao|aur|ke\s*liye|thoda)\b/i],
  ];

  for (const row of chatRows) {
    try {
      const msgs = JSON.parse(row.messages_json || '[]') as { role: string; content: string }[];
      for (const m of msgs) {
        if (m.role !== 'user') continue;
        for (const [label, regex] of signalMatchers) {
          if (regex.test(m.content)) {
            signalCounts.set(label, (signalCounts.get(label) || 0) + 1);
          }
        }
      }
    } catch {
      // ignore malformed session json
    }
  }

  const chatSignals = [...signalCounts.entries()]
    .filter(([, cnt]) => cnt >= 2)
    .sort((a, b) => b[1] - a[1])
    .map(([label]) => label);

  if (orderRows.length === 0) {
    return {
      total_orders: 0,
      cold_start: true,
      cuisine_affinities: [],
      preferred_spice: null,
      typical_spend: null,
      time_slot_habit: null,
      strong_favorites: [],
      tried_once: [],
      top_dishes: [],
      chat_intent_signals: chatSignals,
      prompt_relevance_hint: null,
    };
  }

  const cuisineWeights = new Map<string, number>();
  const restStats = new Map<string, { name: string; count: number; weight: number }>();
  const dishStats = new Map<string, { name: string; restName: string; count: number; weight: number }>();
  const currentSlot = getTimeSlot(new Date());
  const currentSlotCuisines = new Map<string, number>();

  let spiceWeightedSum = 0;
  let spiceTotalWeight = 0;
  let spendWeightedSum = 0;
  let spendTotalWeight = 0;
  let minSub = Infinity;
  let maxSub = 0;

  for (const ord of orderRows) {
    const createdMs = new Date(ord.created_at).getTime() || nowMs;
    const ageDays = Math.max(0, (nowMs - createdMs) / (1000 * 60 * 60 * 24));
    const decayWeight = Math.exp(-DECAY_LAMBDA * ageDays);

    spendWeightedSum += ord.subtotal * decayWeight;
    spendTotalWeight += decayWeight;
    if (ord.subtotal < minSub) minSub = ord.subtotal;
    if (ord.subtotal > maxSub) maxSub = ord.subtotal;

    const cuisine = cuisineByRest.get(ord.restaurant_id) || 'Mixed';
    cuisineWeights.set(cuisine, (cuisineWeights.get(cuisine) || 0) + decayWeight);

    if (getTimeSlot(new Date(createdMs)) === currentSlot) {
      currentSlotCuisines.set(cuisine, (currentSlotCuisines.get(cuisine) || 0) + decayWeight);
    }

    const rs = restStats.get(ord.restaurant_id) || { name: ord.restaurant_name, count: 0, weight: 0 };
    rs.count += 1;
    rs.weight += decayWeight;
    restStats.set(ord.restaurant_id, rs);

    let items: CartItem[] = [];
    try {
      items = JSON.parse(ord.items_json || '[]');
    } catch {
      items = [];
    }
    for (const item of items) {
      const itemWeight = decayWeight * Math.max(1, item.quantity || 1);
      if (typeof item.spice_level === 'number') {
        spiceWeightedSum += item.spice_level * itemWeight;
        spiceTotalWeight += itemWeight;
      }
      const ds = dishStats.get(item.dish_id) || {
        name: item.dish_name,
        restName: ord.restaurant_name,
        count: 0,
        weight: 0,
      };
      ds.count += item.quantity || 1;
      ds.weight += itemWeight;
      dishStats.set(item.dish_id, ds);
    }
  }

  // Normalize cuisine affinities (Laplace-smoothed probability distribution)
  const totalCuisineW = [...cuisineWeights.values()].reduce((s, v) => s + v, 0) || 1;
  const cuisineAffinities = [...cuisineWeights.entries()]
    .map(([cuisine, w]) => ({ cuisine, score: Number((w / totalCuisineW).toFixed(2)) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 4);

  const spiceMean = spiceTotalWeight > 0 ? Number((spiceWeightedSum / spiceTotalWeight).toFixed(1)) : null;

  const strongFavorites = [...restStats.entries()]
    .filter(([, s]) => s.count >= 2)
    .sort((a, b) => b[1].weight - a[1].weight)
    .slice(0, 3)
    .map(([restaurant_id, s]) => ({
      restaurant_id,
      restaurant_name: s.name,
      order_count: s.count,
      affinity: Number(s.weight.toFixed(2)),
    }));

  const triedOnce = [...restStats.entries()]
    .filter(([, s]) => s.count === 1)
    .map(([restaurant_id, s]) => ({ restaurant_id, restaurant_name: s.name }));

  const topDishes = [...dishStats.entries()]
    .sort((a, b) => b[1].weight - a[1].weight)
    .slice(0, 5)
    .map(([dish_id, d]) => ({
      dish_id,
      dish_name: d.name,
      restaurant_name: d.restName,
      count: d.count,
      affinity: Number(d.weight.toFixed(2)),
    }));

  const topSlotCuisine = [...currentSlotCuisines.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  const timeSlotHabit = topSlotCuisine
    ? `Usually orders ${topSlotCuisine} during ${currentSlot}`
    : null;

  // Score runtime prompt relevance against learned patterns
  let promptRelevanceHint: string | null = null;
  const pLower = currentPrompt.toLowerCase();
  if (pLower) {
    const matchedCuisine = cuisineAffinities.find((c) => pLower.includes(c.cuisine.toLowerCase()));
    if (matchedCuisine) {
      promptRelevanceHint = `User prompt matches learned cuisine "${matchedCuisine.cuisine}" (affinity ${Math.round(
        matchedCuisine.score * 100
      )}%).`;
    } else if (/\b(usual|favorite|favourite|repeat|last time|again)\b/i.test(pLower) && strongFavorites[0]) {
      promptRelevanceHint = `User is asking about repeat favorites; top repeated spot is ${strongFavorites[0].restaurant_name} (${strongFavorites[0].order_count}x).`;
    }
  }

  return {
    total_orders: orderRows.length,
    cold_start: false,
    cuisine_affinities: cuisineAffinities,
    preferred_spice: spiceMean !== null ? { mean: spiceMean, label: spiceLabel(spiceMean) } : null,
    typical_spend:
      spendTotalWeight > 0
        ? {
            avg_subtotal: Math.round(spendWeightedSum / spendTotalWeight),
            min_subtotal: Math.round(minSub),
            max_subtotal: Math.round(maxSub),
          }
        : null,
    time_slot_habit: timeSlotHabit,
    strong_favorites: strongFavorites,
    tried_once: triedOnce,
    top_dishes: topDishes,
    chat_intent_signals: chatSignals,
    prompt_relevance_hint: promptRelevanceHint,
  };
}
