import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import { Router } from 'express';
import { z } from 'zod';
import { getDb } from '../db.js';
import {
  AuthenticatedRequest,
  createEvalUser,
  getUserById,
  normalizeDiet,
  requireAuth,
  signToken,
} from '../auth.js';
import { getCityCenter } from '../utils/geo.js';

export const authRouter = Router();

const signupSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
  name: z.string().min(1).max(80),
  city: z.string().min(1).default('Bengaluru'),
  address: z.string().optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg', 'non-veg']).default('veg'),
  allergens: z.array(z.string()).default([]),
  default_budget: z.number().int().positive().default(500),
});

authRouter.post('/auth/signup', (req, res) => {
  const parsed = signupSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid signup payload', details: parsed.error.flatten() });
    return;
  }

  const data = parsed.data;
  const db = getDb();
  const existing = db.prepare('SELECT id FROM users WHERE LOWER(email) = LOWER(?)').get(data.email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  const id = `usr_${crypto.randomUUID()}`;
  const center = getCityCenter(data.city);
  const diet = normalizeDiet(data.diet);
  const allergens = data.allergens.map((a) => a.toLowerCase().trim()).filter(Boolean);
  const hash = bcrypt.hashSync(data.password, 10);
  const createdAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens, default_budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
  `).run(
    id,
    data.email.toLowerCase().trim(),
    hash,
    data.name.trim(),
    data.city.trim(),
    data.address?.trim() || center.defaultAddress,
    center.lat,
    center.lng,
    diet,
    JSON.stringify(allergens),
    data.default_budget,
    createdAt
  );

  const user = getUserById(id)!;
  const token = signToken({ sub: user.id, email: user.email });
  res.status(201).json({ token, user });
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

authRouter.post('/auth/login', (req, res) => {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid login payload' });
    return;
  }
  const db = getDb();
  const row = db
    .prepare('SELECT id, email, password_hash FROM users WHERE LOWER(email) = LOWER(?)')
    .get(parsed.data.email.trim()) as { id: string; email: string; password_hash: string } | undefined;

  if (!row || !bcrypt.compareSync(parsed.data.password, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password' });
    return;
  }

  const user = getUserById(row.id)!;
  const token = signToken({ sub: user.id, email: user.email });
  res.json({ token, user });
});

authRouter.get('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  res.json({ user: req.user });
});

const updateProfileSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  city: z.string().min(1).optional(),
  address: z.string().min(1).optional(),
  diet: z.enum(['veg', 'jain', 'eggetarian', 'nonveg', 'non-veg']).optional(),
  allergens: z.array(z.string()).optional(),
  default_budget: z.number().int().positive().optional(),
});

authRouter.put('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const parsed = updateProfileSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid profile update', details: parsed.error.flatten() });
    return;
  }

  const current = req.user!;
  const data = parsed.data;
  const city = data.city?.trim() || current.city;
  const center = data.city ? getCityCenter(city) : { lat: current.lat, lng: current.lng, defaultAddress: current.address };
  const address = data.address?.trim() || (data.city ? center.defaultAddress : current.address);
  const diet = data.diet ? normalizeDiet(data.diet) : current.diet;
  const allergens = data.allergens
    ? data.allergens.map((a) => a.toLowerCase().trim()).filter(Boolean)
    : current.allergens;
  const defaultBudget = data.default_budget ?? current.default_budget;
  const name = data.name?.trim() || current.name;

  const db = getDb();
  db.prepare(`
    UPDATE users
    SET name = ?, city = ?, address = ?, lat = ?, lng = ?, diet = ?, allergens = ?, default_budget = ?
    WHERE id = ?
  `).run(name, city, address, center.lat, center.lng, diet, JSON.stringify(allergens), defaultBudget, current.id);

  const updated = getUserById(current.id)!;
  res.json({ user: updated });
});

// Required contract for automated evaluation tests
const evalTokenSchema = z.object({
  diet: z.string().optional(),
  allergens: z.array(z.string()).optional(),
  city: z.string().optional(),
  budget: z.number().optional(),
  address: z.string().optional(),
});

authRouter.post('/eval/token', (req, res) => {
  const parsed = evalTokenSchema.safeParse(req.body || {});
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid eval profile', details: parsed.error.flatten() });
    return;
  }
  const { token, user } = createEvalUser(parsed.data);
  res.status(201).json({ token, user_id: user.id, profile: user });
});
