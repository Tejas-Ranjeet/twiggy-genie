import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { DatabaseSync } from 'node:sqlite';
import { getCityCenter } from './utils/geo.js';

interface RawRestaurant {
  id: string;
  name: string;
  city: string;
  cuisine: string;
  description: string;
  lat: number;
  lng: number;
  rating: number;
  open_hours: string;
  is_open: boolean;
  price_band: number;
}

interface RawDish {
  id: string;
  restaurant_id: string;
  name: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  rating: number;
}

export function seedDatabase(db: DatabaseSync, datasetDir?: string): { restaurants: number; dishes: number } {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM restaurants').get() as { cnt: number };
  if (existing.cnt > 0) {
    const dishCnt = (db.prepare('SELECT COUNT(*) as cnt FROM dishes').get() as { cnt: number }).cnt;
    return { restaurants: existing.cnt, dishes: dishCnt };
  }

  const baseDir = datasetDir || path.resolve(process.cwd(), 'dataset', 'twiggy_genie_v1');
  const restaurantsRaw: RawRestaurant[] = JSON.parse(
    fs.readFileSync(path.join(baseDir, 'restaurants.json'), 'utf-8')
  );
  const dishesRaw: RawDish[] = JSON.parse(
    fs.readFileSync(path.join(baseDir, 'dishes.json'), 'utf-8')
  );

  const insertRest = db.prepare(`
    INSERT INTO restaurants (id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const insertDish = db.prepare(`
    INSERT INTO dishes (id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens, price, prep_minutes, rating)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  db.exec('BEGIN');
  try {
    for (const r of restaurantsRaw) {
      insertRest.run(
        r.id,
        r.name,
        r.city,
        r.cuisine,
        r.description,
        r.lat,
        r.lng,
        r.rating,
        r.open_hours,
        r.is_open ? 1 : 0,
        r.price_band
      );
    }

    for (const d of dishesRaw) {
      insertDish.run(
        d.id,
        d.restaurant_id,
        d.name,
        d.veg_type,
        d.jain_friendly ? 1 : 0,
        d.spice_level,
        JSON.stringify(d.allergens || []),
        d.price,
        d.prep_minutes,
        d.rating
      );
    }

    // Seed demo user for quick login
    const demoExists = db.prepare('SELECT id FROM users WHERE email = ?').get('demo@twiggy.in');
    if (!demoExists) {
      const center = getCityCenter('Bengaluru');
      const hash = bcrypt.hashSync('demo1234', 10);
      db.prepare(`
        INSERT INTO users (id, email, password_hash, name, city, address, lat, lng, diet, allergens, default_budget, is_eval, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
      `).run(
        'user_demo_01',
        'demo@twiggy.in',
        hash,
        'Tejas Demo',
        'Bengaluru',
        center.defaultAddress,
        center.lat,
        center.lng,
        'veg',
        JSON.stringify(['peanut']),
        500,
        new Date().toISOString()
      );
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return { restaurants: restaurantsRaw.length, dishes: dishesRaw.length };
}
