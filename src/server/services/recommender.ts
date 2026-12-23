import { analyzeUserPatterns, type LearnedPatternSummary } from './userPatternAnalyzer.js';
import { getCachedCityWeatherSummary } from '../utils/weather.js';
import type { Dish, Restaurant, UserProfile } from '../../shared/types.js';

export interface ScoredDish extends Dish {
  eta_minutes: number;
  match_score: number;
  match_reasons: string[];
}

function getContextKeywords(): { slot: string; keywords: RegExp } {
  const h = new Date().getHours();
  if (h >= 6 && h < 11) {
    return {
      slot: 'breakfast',
      keywords: /\b(dosa|idli|upma|poha|vada|paratha|chai|coffee|omelette|uttapam)\b/i,
    };
  }
  if (h >= 11 && h < 16) {
    return {
      slot: 'lunch',
      keywords: /\b(thali|biryani|rice|meal|bowl|curry|dal|roti|paneer|pulao)\b/i,
    };
  }
  if (h >= 16 && h < 19) {
    return {
      slot: 'evening snack',
      keywords: /\b(chaat|samosa|vada|pakora|rasmalai|gulab|custard|cake|momos|fries|chai)\b/i,
    };
  }
  return {
    slot: 'dinner',
    keywords: /\b(biryani|tikka|masala|butter|noodles|fried rice|curry|korma|kebab|tandoori|khichdi)\b/i,
  };
}

/**
 * Multi-factor Hybrid Personalized Dish Scorer (0-100):
 * 1. Quality (Restaurant + Dish rating): 25 pts
 * 2. Delivery Speed (ETA): 15 pts
 * 3. Budget Alignment (user.default_budget & learned spend): 15 pts
 * 4. Learned Cuisine & Past-Order Affinity (time-decayed): 25 pts
 * 5. Learned Spice Preference Match: 10 pts
 * 6. Time-of-Day & Live Weather Fit: 10 pts
 */
export function scoreDishForUser(
  dish: Dish & { eta_minutes: number },
  restaurant: Pick<Restaurant, 'id' | 'name' | 'cuisine' | 'rating'>,
  user: UserProfile,
  patterns: LearnedPatternSummary,
  weatherSummary: string | null
): ScoredDish {
  const reasons: string[] = [];

  // 1. Quality (25 pts)
  const restRatingScore = (Math.min(5, Math.max(0, restaurant.rating)) / 5) * 15;
  const dishRatingScore = (Math.min(5, Math.max(0, dish.rating)) / 5) * 10;
  let score = restRatingScore + dishRatingScore;
  if (restaurant.rating >= 4.4) {
    reasons.push(`Top-rated (${restaurant.rating}★)`);
  }

  // 2. Delivery Speed (15 pts)
  const etaScore = Math.max(0, Math.min(15, 15 - (dish.eta_minutes - 15) * 0.4));
  score += etaScore;
  if (dish.eta_minutes <= 25) {
    reasons.push(`Fast ${dish.eta_minutes} min ETA`);
  }

  // 3. Budget Fit (15 pts)
  const effectiveBudget =
    patterns.typical_spend && patterns.typical_spend.avg_subtotal > 0
      ? Math.round((user.default_budget * 0.65) + (patterns.typical_spend.avg_subtotal * 0.35))
      : user.default_budget;
  if (dish.price <= effectiveBudget) {
    score += 15;
    if (dish.price <= user.default_budget) {
      reasons.push(`Fits ₹${user.default_budget} budget`);
    }
  } else {
    const overRatio = (dish.price - effectiveBudget) / Math.max(1, effectiveBudget);
    score += Math.max(0, 15 - overRatio * 20);
  }

  // 4. Learned Cuisine & Dish Affinity (25 pts)
  if (!patterns.cold_start) {
    const cuisineMatch = patterns.cuisine_affinities.find(
      (c) => c.cuisine.toLowerCase() === restaurant.cuisine.toLowerCase()
    );
    if (cuisineMatch) {
      score += Math.min(15, cuisineMatch.score * 25);
      reasons.push(`Matches your ${restaurant.cuisine} taste`);
    }
    const favRest = patterns.strong_favorites.find((f) => f.restaurant_id === restaurant.id);
    if (favRest) {
      score += 6;
      reasons.push(`Repeated favorite (${favRest.order_count}x)`);
    }
    const topDish = patterns.top_dishes.find((d) => d.dish_id === dish.id);
    if (topDish) {
      score += 4;
    }
  } else {
    // Cold start neutral baseline so scores remain well-calibrated
    score += 10;
  }

  // 5. Spice Preference Match (10 pts)
  if (patterns.preferred_spice) {
    const spiceDiff = Math.abs(dish.spice_level - patterns.preferred_spice.mean);
    const spiceScore = Math.max(0, 10 - spiceDiff * 2.5);
    score += spiceScore;
    if (spiceDiff <= 0.8) {
      reasons.push(`${patterns.preferred_spice.label} spice match`);
    }
  } else {
    score += 6;
  }

  // 6. Time-of-Day & Live Weather Context (10 pts)
  const ctx = getContextKeywords();
  if (ctx.keywords.test(dish.name)) {
    score += 6;
    reasons.push(`Great for ${ctx.slot}`);
  }
  if (weatherSummary) {
    const wLower = weatherSummary.toLowerCase();
    const isRainOrCool = /rain|thunder|cool|fog/.test(wLower);
    const isHot = /hot|sunny/.test(wLower);
    if (isRainOrCool && /\b(biryani|curry|soup|chai|pakora|masala|khichdi|noodles)\b/i.test(dish.name)) {
      score += 4;
      reasons.push('Matches current weather');
    } else if (isHot && /\b(lassi|salad|custard|curd|idli|poha|raita|ice)\b/i.test(dish.name)) {
      score += 4;
      reasons.push('Refreshing for warm weather');
    } else {
      score += 2;
    }
  } else {
    score += 2;
  }

  return {
    ...dish,
    match_score: Math.round(Math.min(100, Math.max(0, score))),
    match_reasons: reasons.slice(0, 3),
  };
}

export function getPersonalizedRecommendations(
  user: UserProfile,
  restaurantsWithDishes: (Restaurant & { matching_dishes?: ScoredDish[] })[],
  limit = 6
): {
  dish: ScoredDish;
  restaurant: Pick<Restaurant, 'id' | 'name' | 'cuisine' | 'rating' | 'eta_minutes' | 'is_open'>;
}[] {
  const candidates: {
    dish: ScoredDish;
    restaurant: Pick<Restaurant, 'id' | 'name' | 'cuisine' | 'rating' | 'eta_minutes' | 'is_open'>;
  }[] = [];

  for (const r of restaurantsWithDishes) {
    if (!r.is_open) continue;
    for (const d of r.matching_dishes || []) {
      candidates.push({
        dish: d,
        restaurant: {
          id: r.id,
          name: r.name,
          cuisine: r.cuisine,
          rating: r.rating,
          eta_minutes: r.eta_minutes,
          is_open: r.is_open,
        },
      });
    }
  }

  return candidates
    .sort((a, b) => b.dish.match_score - a.dish.match_score || b.restaurant.rating - a.restaurant.rating)
    .slice(0, limit);
}

export { analyzeUserPatterns, getCachedCityWeatherSummary };
