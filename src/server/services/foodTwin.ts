import { getDb } from '../db.js';
import { analyzeUserPatterns } from './userPatternAnalyzer.js';
import { searchRestaurants } from './commerce.js';
import type { CartItem, Order, UserProfile } from '../../shared/types.js';

export interface FoodTwinProfile {
  user_id: string;
  cold_start: boolean;
  confidence: number;
  data_freshness: string;
  personality_title: string;
  personality_description: string;
  cuisine_personality: {
    preferred_cuisine: string | null;
    secondary_cuisines: string[];
    unexplored_cuisines: string[];
    distribution: { cuisine: string; score: number }[];
  };
  taste_personality: {
    spice_label: string;
    spice_mean: number | null;
    sweet_vs_savory: 'Sweet-leaning' | 'Savory-leaning' | 'Balanced' | 'Unknown';
    style: 'Comfort-focused' | 'Exploratory' | 'Balanced' | 'Getting to know you';
  };
  spending_personality: {
    avg_spend: number;
    min_spend: number;
    max_spend: number;
    default_budget: number;
    price_sensitivity: 'Budget-smart' | 'Moderate' | 'Flexible';
  };
  ordering_personality: {
    total_orders: number;
    favorite_time_slot: string | null;
    weekday_orders: number;
    weekend_orders: number;
    repeat_rate_pct: number;
    favorite_restaurants: { restaurant_id: string; restaurant_name: string; order_count: number }[];
    most_ordered_dishes: { dish_id: string; dish_name: string; restaurant_name: string; count: number }[];
  };
  discovery_personality: {
    cuisines_tried: number;
    total_city_cuisines: number;
    restaurants_discovered: number;
    unique_dishes_tried: number;
    suggested_next_discovery: {
      cuisine: string;
      dish_name: string;
      restaurant_name: string;
      price: number;
      eta_minutes: number;
    } | null;
  };
  inference_explanations: string[];
}

function classifyPersonality(
  patterns: ReturnType<typeof analyzeUserPatterns>,
  sweetCount: number,
  totalItems: number,
  uniqueCuisines: number,
  userBudget: number
): { title: string; description: string } {
  if (patterns.cold_start) {
    return {
      title: 'Getting to Know You',
      description:
        'Your Food Twin is getting to know you. Complete your first order or chat with Genie to unlock your personalized taste, spice, and discovery profile.',
    };
  }
  if (totalItems > 0 && sweetCount / totalItems >= 0.45) {
    return {
      title: 'The Dessert Enthusiast',
      description:
        'You have a noticeable sweet tooth and frequently gravitate toward desserts and celebratory treats.',
    };
  }
  if (patterns.preferred_spice && patterns.preferred_spice.mean >= 3.6) {
    return {
      title: 'The Spice Explorer',
      description:
        'You consistently pick bold, fiery dishes with high spice levels and rich masala profiles.',
    };
  }
  if (uniqueCuisines >= 3 && patterns.total_orders >= 3) {
    return {
      title: 'The Cuisine Adventurer',
      description:
        'You love mixing things up across multiple cuisines and discovering new restaurants around your city.',
    };
  }
  if (
    patterns.typical_spend &&
    patterns.typical_spend.avg_subtotal <= Math.round(userBudget * 0.85)
  ) {
    return {
      title: 'The Budget-Smart Eater',
      description:
        'You consistently find great-value meals well within your configured budget without sacrificing ratings.',
    };
  }
  if (patterns.strong_favorites.length > 0) {
    return {
      title: 'The Comfort Food Lover',
      description:
        'You know what you love and enjoy returning to trusted favorite restaurants and signature dishes.',
    };
  }
  return {
    title: 'The Classic Food Lover',
    description:
      'You enjoy balanced, well-rated meals tailored to your dietary and allergen guardrails.',
  };
}

export function invalidateFoodTwinCache(userId: string): void {
  const db = getDb();
  db.prepare('DELETE FROM food_twin_snapshots WHERE user_id = ?').run(userId);
}

export function getFoodTwin(
  user: UserProfile,
  options: { forceRefresh?: boolean } = {}
): FoodTwinProfile {
  const db = getDb();
  const orderCountRow = db
    .prepare("SELECT COUNT(*) as cnt FROM orders WHERE user_id = ? AND status != 'CANCELLED'")
    .get(user.id) as { cnt: number };
  const currentOrderCount = orderCountRow.cnt;

  if (!options.forceRefresh) {
    const cached = db
      .prepare('SELECT profile_json, order_count FROM food_twin_snapshots WHERE user_id = ?')
      .get(user.id) as { profile_json: string; order_count: number } | undefined;
    if (cached && cached.order_count === currentOrderCount) {
      return JSON.parse(cached.profile_json) as FoodTwinProfile;
    }
  }

  const patterns = analyzeUserPatterns(user);

  // Determine all cuisines available in user's city
  const cityCuisinesRows = db
    .prepare('SELECT DISTINCT cuisine FROM restaurants WHERE LOWER(city) = LOWER(?) AND is_open = 1')
    .all(user.city) as { cuisine: string }[];
  const allCityCuisines = cityCuisinesRows.map((r) => r.cuisine);
  const triedCuisineSet = new Set(patterns.cuisine_affinities.map((c) => c.cuisine.toLowerCase()));
  const unexploredCuisines = allCityCuisines.filter((c) => !triedCuisineSet.has(c.toLowerCase()));

  // Compute weekday vs weekend, sweet vs savory, and unique dish stats from actual orders
  const orders = db
    .prepare(
      "SELECT items_json, restaurant_id, created_at FROM orders WHERE user_id = ? AND status != 'CANCELLED'"
    )
    .all(user.id) as { items_json: string; restaurant_id: string; created_at: string }[];

  let weekdayOrders = 0;
  let weekendOrders = 0;
  let sweetItems = 0;
  let totalItems = 0;
  const uniqueRestaurants = new Set<string>();
  const uniqueDishes = new Set<string>();

  for (const ord of orders) {
    uniqueRestaurants.add(ord.restaurant_id);
    const day = new Date(ord.created_at).getDay();
    if (day === 0 || day === 6) weekendOrders++;
    else weekdayOrders++;

    try {
      const items = JSON.parse(ord.items_json || '[]') as CartItem[];
      for (const it of items) {
        totalItems += it.quantity || 1;
        uniqueDishes.add(it.dish_id);
        if (/\b(rasmalai|gulab|jamun|custard|cake|halwa|kheer|ice cream|brownie|sweet|dessert)\b/i.test(it.dish_name)) {
          sweetItems += it.quantity || 1;
        }
      }
    } catch {
      // ignore malformed
    }
  }

  const repeatOrders = orders.length - uniqueRestaurants.size;
  const repeatRatePct = orders.length > 0 ? Math.max(0, Math.round((repeatOrders / orders.length) * 100)) : 0;

  const { title, description } = classifyPersonality(
    patterns,
    sweetItems,
    totalItems,
    patterns.cuisine_affinities.length,
    user.default_budget
  );

  // Suggested next discovery from an unexplored cuisine (safe for user's diet & allergens)
  let suggestedDiscovery: FoodTwinProfile['discovery_personality']['suggested_next_discovery'] = null;
  const targetCuisine = unexploredCuisines[0] || allCityCuisines[0];
  if (targetCuisine) {
    const search = searchRestaurants(user, {
      cuisine: targetCuisine,
      open_only: true,
      max_price: user.default_budget,
      limit: 3,
    });
    const pickRest = search.restaurants.find((r) => (r.matching_dishes || []).length > 0);
    const pickDish = pickRest?.matching_dishes?.[0];
    if (pickRest && pickDish) {
      suggestedDiscovery = {
        cuisine: pickRest.cuisine,
        dish_name: pickDish.name,
        restaurant_name: pickRest.name,
        price: pickDish.price,
        eta_minutes: pickDish.eta_minutes,
      };
    }
  }

  const explanations: string[] = [];
  if (patterns.cold_start) {
    explanations.push(
      `Your profile is active (${user.diet} diet, ₹${user.default_budget} budget in ${user.city}), with 0 completed orders so far.`
    );
  } else {
    if (patterns.cuisine_affinities[0]) {
      explanations.push(
        `Top cuisine "${patterns.cuisine_affinities[0].cuisine}" (${Math.round(
          patterns.cuisine_affinities[0].score * 100
        )}% time-decayed affinity) derived from ${orders.length} order(s).`
      );
    }
    if (patterns.preferred_spice) {
      explanations.push(
        `Spice level "${patterns.preferred_spice.label}" (${patterns.preferred_spice.mean}/5) weighted across your ordered dishes.`
      );
    }
    if (patterns.typical_spend) {
      explanations.push(
        `Typical order subtotal averages ₹${patterns.typical_spend.avg_subtotal} against your ₹${user.default_budget} default budget.`
      );
    }
  }

  const nowIso = new Date().toISOString();
  const profile: FoodTwinProfile = {
    user_id: user.id,
    cold_start: patterns.cold_start,
    confidence: patterns.cold_start ? 0 : Math.min(98, 25 + orders.length * 14),
    data_freshness: nowIso,
    personality_title: title,
    personality_description: description,
    cuisine_personality: {
      preferred_cuisine: patterns.cuisine_affinities[0]?.cuisine || null,
      secondary_cuisines: patterns.cuisine_affinities.slice(1).map((c) => c.cuisine),
      unexplored_cuisines: unexploredCuisines.slice(0, 6),
      distribution: patterns.cuisine_affinities,
    },
    taste_personality: {
      spice_label: patterns.preferred_spice?.label || 'Not yet learned',
      spice_mean: patterns.preferred_spice?.mean ?? null,
      sweet_vs_savory:
        totalItems === 0
          ? 'Unknown'
          : sweetItems / totalItems >= 0.45
            ? 'Sweet-leaning'
            : sweetItems / totalItems <= 0.15
              ? 'Savory-leaning'
              : 'Balanced',
      style: patterns.cold_start
        ? 'Getting to know you'
        : unexploredCuisines.length < allCityCuisines.length / 2
          ? 'Exploratory'
          : repeatRatePct >= 40
            ? 'Comfort-focused'
            : 'Balanced',
    },
    spending_personality: {
      avg_spend: patterns.typical_spend?.avg_subtotal ?? 0,
      min_spend: patterns.typical_spend?.min_subtotal ?? 0,
      max_spend: patterns.typical_spend?.max_subtotal ?? 0,
      default_budget: user.default_budget,
      price_sensitivity:
        !patterns.typical_spend || patterns.typical_spend.avg_subtotal <= user.default_budget * 0.75
          ? 'Budget-smart'
          : patterns.typical_spend.avg_subtotal <= user.default_budget
            ? 'Moderate'
            : 'Flexible',
    },
    ordering_personality: {
      total_orders: orders.length,
      favorite_time_slot: patterns.time_slot_habit,
      weekday_orders: weekdayOrders,
      weekend_orders: weekendOrders,
      repeat_rate_pct: repeatRatePct,
      favorite_restaurants: patterns.strong_favorites,
      most_ordered_dishes: patterns.top_dishes,
    },
    discovery_personality: {
      cuisines_tried: patterns.cuisine_affinities.length,
      total_city_cuisines: allCityCuisines.length,
      restaurants_discovered: uniqueRestaurants.size,
      unique_dishes_tried: uniqueDishes.size,
      suggested_next_discovery: suggestedDiscovery,
    },
    inference_explanations: explanations,
  };

  db.prepare(`
    INSERT INTO food_twin_snapshots (user_id, profile_json, order_count, updated_at)
    VALUES (?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      profile_json = excluded.profile_json,
      order_count = excluded.order_count,
      updated_at = excluded.updated_at
  `).run(user.id, JSON.stringify(profile), currentOrderCount, nowIso);

  return profile;
}
