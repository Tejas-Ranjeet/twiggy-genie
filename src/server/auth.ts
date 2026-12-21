import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import type { Request, Response, NextFunction } from 'express';
import { getDb } from './db.js';
import { getCityCenter } from './utils/geo.js';
import type { DietType, UserProfile } from '../shared/types.js';

const getJwtSecret = () => process.env.JWT_SECRET || 'twiggy-genie-dev-secret-2026';

function base64UrlEncode(input: string | Buffer): string {
  return Buffer.from(input)
    .toString('base64')
    .replace(/=/g, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');
}

function base64UrlDecode(input: string): string {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  return Buffer.from(padded, 'base64').toString('utf-8');
}

export function signToken(payload: { sub: string; email: string }): string {
  const header = base64UrlEncode(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const exp = Math.floor(Date.now() / 1000) + 60 * 60 * 24 * 30; // 30 days
  const body = base64UrlEncode(JSON.stringify({ ...payload, exp }));
  const signature = base64UrlEncode(
    crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest()
  );
  return `${header}.${body}.${signature}`;
}

export function verifyToken(token: string): { sub: string; email: string } | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, body, sig] = parts;
    const expectedSig = base64UrlEncode(
      crypto.createHmac('sha256', getJwtSecret()).update(`${header}.${body}`).digest()
    );
    const sigBuf = Buffer.from(sig);
    const expBuf = Buffer.from(expectedSig);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }
    const decoded = JSON.parse(base64UrlDecode(body)) as { sub: string; email: string; exp: number };
    if (!decoded.sub || (decoded.exp && decoded.exp < Math.floor(Date.now() / 1000))) {
      return null;
    }
    return { sub: decoded.sub, email: decoded.email };
  } catch {
    return null;
  }
}

interface UserRow {
  id: string;
  email: string;
  password_hash: string;
  name: string;
  city: string;
  address: string;
  lat: number;
  lng: number;
  diet: string;
  allergens: string;
  default_budget: number;
  created_at: string;
}

export function rowToUserProfile(row: UserRow): UserProfile {
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    city: row.city,
    address: row.address,
    lat: row.lat,
    lng: row.lng,
    diet: normalizeDiet(row.diet),
    allergens: JSON.parse(row.allergens || '[]'),
    default_budget: row.default_budget,
    created_at: row.created_at,
  };
}

export function normalizeDiet(diet: string | undefined): DietType {
  const d = (diet || 'veg').toLowerCase().trim();
  if (d === 'jain') return 'jain';
  if (d === 'eggetarian' || d === 'egg') return 'eggetarian';
  if (d === 'nonveg' || d === 'non-veg') return 'nonveg';
  return 'veg';
}

export function getUserById(userId: string): UserProfile | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM users WHERE id = ?').get(userId) as UserRow | undefined;
  return row ? rowToUserProfile(row) : null;
}

export function authenticateBearer(authHeader: string | undefined): UserProfile | null {
  if (!authHeader) return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const claims = verifyToken(match[1].trim());
  if (!claims) return null;
  return getUserById(claims.sub);
}

export function createEvalUser(input: {
  diet?: string;
  allergens?: string[];
  city?: string;
  budget?: number;
  address?: string;
}): { user: UserProfile; token: string } {
  const db = getDb();
  const id = `eval_${crypto.randomUUID()}`;
  const email = `${id}@eval.twiggy.local`;
  const city = input.city?.trim() || 'Bengaluru';
  const center = getCityCenter(city);
  const diet = normalizeDiet(input.diet);
  const allergens = Array.isArray(input.allergens)
    ? input.allergens.map((a) => String(a).toLowerCase().trim()).filter(Boolean)
    : [];
  const defaultBudget = typeof input.budget === 'number' && input.budget > 0 ? Math.round(input.budget) : 500;
  const address = input.address?.trim() || center.defaultAddress;
  const createdAt = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens, default_budget, is_eval, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `).run(
    id,
    email,
    bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), 4),
    `Eval User (${diet})`,
    city,
    address,
    center.lat,
    center.lng,
    diet,
    JSON.stringify(allergens),
    defaultBudget,
    createdAt
  );

  const user = getUserById(id)!;
  const token = signToken({ sub: user.id, email: user.email });
  return { user, token };
}

export interface AuthenticatedRequest extends Request {
  user?: UserProfile;
}

export function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = authenticateBearer(req.headers.authorization);
  if (!user) {
    res.status(401).json({ error: 'Unauthorized: missing or invalid Bearer token' });
    return;
  }
  req.user = user;
  next();
}
