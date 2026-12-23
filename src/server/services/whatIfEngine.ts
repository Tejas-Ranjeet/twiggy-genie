import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { searchRestaurants, viewCart } from './commerce.js';
import type { ScoredDish } from './recommender.js';
import type { UserProfile } from '../../shared/types.js';

export type WhatIfScenarioType =
  | 'budget_change'
  | 'restaurant_comparison'
  | 'delivery_speed'
  | 'cart_optimization'
  | 'group_order'
  | 'preference_change';

export type WhatIfPriority =
  | 'lowest_cost'
  | 'fastest_delivery'
  | 'highest_rating'
  | 'best_match'
  | 'best_value';

export interface WhatIfInput {
  scenario_type: WhatIfScenarioType;
  query?: string;
  cuisine?: string;
  new_budget?: number;
  max_spice?: number;
  group_size?: number;
  priority?: WhatIfPriority;
}

export interface WhatIfOption {
  dish_id: string;
  dish_name: string;
  restaurant_id: string;
  restaurant_name: string;
  cuisine: string;
  rating: number;
  unit_price: number;
  delivery_fee: number;
  total_cost: number;
  eta_minutes: number;
  spice_level: number;
  match_score: number;
  savings_vs_baseline: number;
  per_person_cost?: number;
  explanation: string;
}

export interface WhatIfResult {
  id: string;
  scenario_type: WhatIfScenarioType;
  priority: WhatIfPriority;
  read_only: true;
  baseline: {
    label: string;
    restaurant_name: string | null;
    subtotal: number;
    delivery_fee: number;
    total: number;
    eta_minutes: number | null;
    item_count: number;
  };
  alternatives: WhatIfOption[];
  trade_off_summary: string;
  created_at: string;
}

function estimateDeliveryFee(subtotal: number): number {
  if (subtotal <= 0) return 0;
  return subtotal >= 500 ? 0 : 30;
}

function sortByPriority(options: WhatIfOption[], priority: WhatIfPriority): WhatIfOption[] {
  return [...options].sort((a, b) => {
    switch (priority) {
      case 'lowest_cost':
        return a.total_cost - b.total_cost || b.rating - a.rating;
      case 'fastest_delivery':
        return a.eta_minutes - b.eta_minutes || b.match_score - a.match_score;
      case 'highest_rating':
        return b.rating - a.rating || a.total_cost - b.total_cost;
      case 'best_value': {
        const valA = a.match_score / Math.max(1, a.total_cost);
        const valB = b.match_score / Math.max(1, b.total_cost);
        return valB - valA;
      }
      case 'best_match':
      default:
        return b.match_score - a.match_score || a.total_cost - b.total_cost;
    }
  });
}

/**
 * Pure read-only counterfactual simulator.
 * Never mutates cart_items, orders, or order_confirmations.
 */
export function runWhatIfSimulation(user: UserProfile, input: WhatIfInput): WhatIfResult {
  const priority: WhatIfPriority =
    input.priority ||
    (input.scenario_type === 'delivery_speed'
      ? 'fastest_delivery'
      : input.scenario_type === 'cart_optimization'
        ? 'lowest_cost'
        : 'best_match');

  const cart = viewCart(user);
  const hasCart = cart.items.length > 0;
  const baselineTotal = hasCart ? cart.total : user.default_budget;
  const baselineEta = hasCart ? cart.estimated_eta_minutes : null;

  const targetBudget =
    input.scenario_type === 'budget_change' && typeof input.new_budget === 'number'
      ? Math.max(50, input.new_budget)
      : input.scenario_type === 'cart_optimization' && hasCart
        ? Math.max(80, cart.subtotal - 1)
        : input.new_budget || user.default_budget;

  const maxSpice =
    input.scenario_type === 'preference_change'
      ? input.max_spice ?? 2
      : input.max_spice;

  const inferredQuery =
    input.query?.trim() ||
    (input.scenario_type === 'cart_optimization' && hasCart
      ? cart.items[0].dish_name.split('(')[0].trim().split(' ').slice(-1)[0]
      : undefined);

  let search = searchRestaurants(user, {
    open_only: true,
    query: inferredQuery,
    cuisine: input.cuisine,
    max_price: input.scenario_type === 'group_order' ? undefined : targetBudget,
    max_spice: maxSpice,
    limit: 25,
  });

  // Fallback to general open safe dishes if narrow query returned 0
  if (search.restaurants.length === 0 && inferredQuery) {
    search = searchRestaurants(user, {
      open_only: true,
      cuisine: input.cuisine,
      max_price: input.scenario_type === 'group_order' ? undefined : targetBudget,
      max_spice: maxSpice,
      limit: 25,
    });
  }

  const groupSize = Math.max(2, Math.min(20, input.group_size || 4));
  const rawOptions: WhatIfOption[] = [];

  for (const rest of search.restaurants) {
    for (const d of (rest.matching_dishes || []) as ScoredDish[]) {
      const qty = input.scenario_type === 'group_order' ? groupSize : 1;
      const subtotal = d.price * qty;
      const deliveryFee = estimateDeliveryFee(subtotal);
      const totalCost = subtotal + deliveryFee;
      const savings = hasCart
        ? cart.total - totalCost
        : targetBudget - totalCost;

      let explanation = '';
      if (input.scenario_type === 'budget_change') {
        explanation = `At ₹${targetBudget} budget, ${d.name} (${rest.name}, ${rest.rating}★) totals ₹${totalCost} with ${d.eta_minutes} min ETA.`;
      } else if (input.scenario_type === 'delivery_speed') {
        explanation = `Arrives in ~${d.eta_minutes} mins from ${rest.name} (${rest.rating}★) for ₹${totalCost}.`;
      } else if (input.scenario_type === 'cart_optimization') {
        explanation =
          savings > 0
            ? `Saves ₹${savings} compared to your current ₹${cart.total} cart.`
            : `Alternative at ₹${totalCost} (${d.eta_minutes} min ETA).`;
      } else if (input.scenario_type === 'group_order') {
        explanation = `Estimated ${groupSize} servings at ₹${Math.round(totalCost / groupSize)}/person (total ₹${totalCost}, ${deliveryFee === 0 ? 'FREE delivery' : `₹${deliveryFee} delivery`}).`;
      } else if (input.scenario_type === 'preference_change') {
        explanation = `Spice ${d.spice_level}/5 from ${rest.name} (${rest.rating}★), safe for your ${user.diet} profile.`;
      } else {
        explanation = `${rest.name} (${rest.rating}★) · ${d.eta_minutes} mins · Match ${d.match_score}/100.`;
      }

      rawOptions.push({
        dish_id: d.id,
        dish_name: d.name,
        restaurant_id: rest.id,
        restaurant_name: rest.name,
        cuisine: rest.cuisine,
        rating: rest.rating,
        unit_price: d.price,
        delivery_fee: deliveryFee,
        total_cost: totalCost,
        eta_minutes: d.eta_minutes,
        spice_level: d.spice_level,
        match_score: d.match_score,
        savings_vs_baseline: savings,
        per_person_cost:
          input.scenario_type === 'group_order' ? Math.round(totalCost / groupSize) : undefined,
        explanation,
      });
    }
  }

  const ranked = sortByPriority(rawOptions, priority);
  // Deduplicate by restaurant so comparisons showcase diverse restaurants
  const seenRests = new Set<string>();
  const diverse: WhatIfOption[] = [];
  for (const opt of ranked) {
    if (seenRests.has(opt.restaurant_id)) continue;
    seenRests.add(opt.restaurant_id);
    diverse.push(opt);
    if (diverse.length >= 4) break;
  }

  const top = diverse[0];
  let tradeOffSummary = 'No matching open alternatives found under current dietary & allergen guardrails.';
  if (top) {
    if (input.scenario_type === 'cart_optimization' && hasCart && top.savings_vs_baseline > 0) {
      tradeOffSummary = `Top alternative "${top.dish_name}" from ${top.restaurant_name} costs ₹${top.total_cost} (saves ₹${top.savings_vs_baseline}) with ~${top.eta_minutes} min ETA.`;
    } else if (input.scenario_type === 'group_order') {
      tradeOffSummary = `For ${groupSize} people, ${top.dish_name} from ${top.restaurant_name} is ~₹${top.per_person_cost}/person (total ₹${top.total_cost}).`;
    } else {
      tradeOffSummary = `Best ${priority.replace(/_/g, ' ')} option: "${top.dish_name}" from ${top.restaurant_name} — ₹${top.total_cost}, ~${top.eta_minutes} min ETA, ${top.rating}★.`;
    }
  }

  const simId = `wif_${crypto.randomBytes(6).toString('hex')}`;
  const now = new Date().toISOString();
  const result: WhatIfResult = {
    id: simId,
    scenario_type: input.scenario_type,
    priority,
    read_only: true,
    baseline: {
      label: hasCart ? `Current Cart (${cart.restaurant_name})` : `Profile Budget (₹${user.default_budget})`,
      restaurant_name: cart.restaurant_name,
      subtotal: hasCart ? cart.subtotal : user.default_budget,
      delivery_fee: hasCart ? cart.delivery_fee : 0,
      total: baselineTotal,
      eta_minutes: baselineEta,
      item_count: cart.item_count,
    },
    alternatives: diverse,
    trade_off_summary: tradeOffSummary,
    created_at: now,
  };

  const db = getDb();
  db.prepare(`
    INSERT INTO what_if_simulations (id, user_id, scenario_type, input_json, result_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(simId, user.id, input.scenario_type, JSON.stringify(input), JSON.stringify(result), now);

  return result;
}
