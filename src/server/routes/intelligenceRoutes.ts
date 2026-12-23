import { Router } from 'express';
import { z } from 'zod';
import { AuthenticatedRequest, requireAuth } from '../auth.js';
import { getFoodTwin } from '../services/foodTwin.js';
import { runWhatIfSimulation } from '../services/whatIfEngine.js';
import { claimMissionReward, getMissionsDashboard } from '../services/foodMission.js';

export const intelligenceRouter = Router();

intelligenceRouter.use(requireAuth);

// --- Food Twin ---
intelligenceRouter.get('/profile/food-twin', (req: AuthenticatedRequest, res) => {
  res.json(getFoodTwin(req.user!));
});

intelligenceRouter.post('/profile/food-twin/refresh', (req: AuthenticatedRequest, res) => {
  res.json(getFoodTwin(req.user!, { forceRefresh: true }));
});

// --- What-If Engine (Read-Only Counterfactual Simulator) ---
const WhatIfSchema = z.object({
  scenario_type: z.enum([
    'budget_change',
    'restaurant_comparison',
    'delivery_speed',
    'cart_optimization',
    'group_order',
    'preference_change',
  ]),
  query: z.string().max(120).optional(),
  cuisine: z.string().max(60).optional(),
  new_budget: z.number().min(50).max(20000).optional(),
  max_spice: z.number().int().min(1).max(5).optional(),
  group_size: z.number().int().min(2).max(20).optional(),
  priority: z
    .enum(['lowest_cost', 'fastest_delivery', 'highest_rating', 'best_match', 'best_value'])
    .optional(),
});

intelligenceRouter.post('/what-if/simulate', (req: AuthenticatedRequest, res) => {
  const parsed = WhatIfSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues.map((i) => i.message).join('; ') });
    return;
  }
  const result = runWhatIfSimulation(req.user!, parsed.data);
  res.json(result);
});

// --- Food Missions & Achievements ---
intelligenceRouter.get('/missions', (req: AuthenticatedRequest, res) => {
  res.json(getMissionsDashboard(req.user!));
});

intelligenceRouter.get('/missions/active', (req: AuthenticatedRequest, res) => {
  const dash = getMissionsDashboard(req.user!);
  res.json({ missions: [...dash.active, ...dash.completed] });
});

intelligenceRouter.get('/missions/history', (req: AuthenticatedRequest, res) => {
  const dash = getMissionsDashboard(req.user!);
  res.json({ history: dash.history, achievements: dash.achievements });
});

intelligenceRouter.post('/missions/:id/claim', (req: AuthenticatedRequest, res) => {
  try {
    const result = claimMissionReward(req.user!, String(req.params.id));
    res.json(result);
  } catch (err: any) {
    const msg = err?.message || 'Unable to claim mission';
    const status = /not found/i.test(msg) ? 404 : 400;
    res.status(status).json({ error: msg });
  }
});
