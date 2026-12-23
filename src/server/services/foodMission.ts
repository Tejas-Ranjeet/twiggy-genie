import crypto from 'node:crypto';
import { getDb } from '../db.js';
import { getFoodTwin } from './foodTwin.js';
import type { Order, UserProfile } from '../../shared/types.js';

export type MissionCategory =
  | 'Cuisine Explorer'
  | 'Dish Explorer'
  | 'Restaurant Explorer'
  | 'Budget Master'
  | 'Taste Adventure';

export type MissionStatus = 'AVAILABLE' | 'IN_PROGRESS' | 'COMPLETED' | 'CLAIMED' | 'EXPIRED';

export interface UserMission {
  id: string;
  user_id: string;
  category: MissionCategory;
  title: string;
  description: string;
  difficulty: 'Easy' | 'Medium' | 'Explorer';
  target_count: number;
  progress: number;
  criteria: {
    type: 'new_cuisine' | 'new_restaurant' | 'within_budget' | 'new_spice' | 'any_order';
    target_cuisine?: string;
    max_budget?: number;
    min_spice?: number;
  };
  status: MissionStatus;
  badge_name: string;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

export interface UserAchievement {
  id: string;
  user_id: string;
  badge_name: string;
  mission_id: string;
  earned_at: string;
}

interface MissionRow {
  id: string;
  user_id: string;
  category: MissionCategory;
  title: string;
  description: string;
  difficulty: 'Easy' | 'Medium' | 'Explorer';
  target_count: number;
  progress: number;
  criteria_json: string;
  status: MissionStatus;
  badge_name: string;
  expires_at: string;
  created_at: string;
  updated_at: string;
}

function rowToMission(row: MissionRow): UserMission {
  return {
    id: row.id,
    user_id: row.user_id,
    category: row.category,
    title: row.title,
    description: row.description,
    difficulty: row.difficulty,
    target_count: row.target_count,
    progress: row.progress,
    criteria: JSON.parse(row.criteria_json || '{}'),
    status: row.status,
    badge_name: row.badge_name,
    expires_at: row.expires_at,
    created_at: row.created_at,
    updated_at: row.updated_at,
  };
}

function expireStaleMissions(userId: string): void {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE user_missions
    SET status = 'EXPIRED', updated_at = ?
    WHERE user_id = ? AND status IN ('AVAILABLE', 'IN_PROGRESS') AND expires_at < ?
  `).run(now, userId, now);
}

/**
 * Generates personalized missions grounded in the user's Food Twin if active missions are fewer than 4.
 */
export function ensurePersonalizedMissions(user: UserProfile): void {
  const db = getDb();
  expireStaleMissions(user.id);

  const activeCount = (
    db
      .prepare(
        "SELECT COUNT(*) as cnt FROM user_missions WHERE user_id = ? AND status IN ('AVAILABLE', 'IN_PROGRESS', 'COMPLETED')"
      )
      .get(user.id) as { cnt: number }
  ).cnt;

  if (activeCount >= 4) return;

  const existingTitles = new Set(
    (
      db
        .prepare("SELECT title FROM user_missions WHERE user_id = ? AND status != 'EXPIRED'")
        .all(user.id) as { title: string }[]
    ).map((r) => r.title)
  );

  const twin = getFoodTwin(user);
  const now = new Date();
  const weekExpiry = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const nowIso = now.toISOString();

  const unexplored = twin.cuisine_personality.unexplored_cuisines[0] || 'South Indian';
  const targetBudget = Math.max(150, user.default_budget);

  const templates: Omit<UserMission, 'id' | 'user_id' | 'progress' | 'created_at' | 'updated_at'>[] = [
    {
      category: 'Restaurant Explorer',
      title: 'Local Food Lover',
      description: `Discover and order from a new restaurant in ${user.city} you haven't ordered from before.`,
      difficulty: 'Easy',
      target_count: 1,
      criteria: { type: 'new_restaurant' },
      status: 'AVAILABLE',
      badge_name: 'Local Food Lover',
      expires_at: weekExpiry,
    },
    {
      category: 'Cuisine Explorer',
      title: `Explore ${unexplored}`,
      description: `Try a dish from ${unexplored} cuisine while respecting your ${user.diet} & allergen guardrails.`,
      difficulty: 'Medium',
      target_count: 1,
      criteria: { type: 'new_cuisine', target_cuisine: unexplored },
      status: 'AVAILABLE',
      badge_name: 'Cuisine Explorer',
      expires_at: weekExpiry,
    },
    {
      category: 'Budget Master',
      title: `Smart Saver (Under ₹${targetBudget})`,
      description: `Complete 2 orders staying within your ₹${targetBudget} budget.`,
      difficulty: 'Medium',
      target_count: 2,
      criteria: { type: 'within_budget', max_budget: targetBudget },
      status: 'AVAILABLE',
      badge_name: 'Budget Master',
      expires_at: weekExpiry,
    },
    {
      category: 'Taste Adventure',
      title: 'Spice Adventurer',
      description: 'Order a dish with spice level 3/5 or higher to explore bold flavors.',
      difficulty: 'Explorer',
      target_count: 1,
      criteria: { type: 'new_spice', min_spice: 3 },
      status: 'AVAILABLE',
      badge_name: 'Spice Adventurer',
      expires_at: weekExpiry,
    },
  ];

  const insert = db.prepare(`
    INSERT INTO user_missions (
      id, user_id, category, title, description, difficulty, target_count, progress,
      criteria_json, status, badge_name, expires_at, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, ?)
  `);

  for (const tpl of templates) {
    if (existingTitles.has(tpl.title)) continue;
    insert.run(
      `msn_${crypto.randomBytes(6).toString('hex')}`,
      user.id,
      tpl.category,
      tpl.title,
      tpl.description,
      tpl.difficulty,
      tpl.target_count,
      JSON.stringify(tpl.criteria),
      tpl.status,
      tpl.badge_name,
      tpl.expires_at,
      nowIso,
      nowIso
    );
  }
}

export function getMissionsDashboard(user: UserProfile): {
  active: UserMission[];
  completed: UserMission[];
  history: UserMission[];
  achievements: UserAchievement[];
  stats: {
    total_completed: number;
    total_claimed: number;
    active_count: number;
  };
} {
  ensurePersonalizedMissions(user);
  const db = getDb();

  const rows = db
    .prepare('SELECT * FROM user_missions WHERE user_id = ? ORDER BY created_at DESC')
    .all(user.id) as unknown as MissionRow[];
  const all = rows.map(rowToMission);

  const achievements = db
    .prepare('SELECT * FROM user_achievements WHERE user_id = ? ORDER BY earned_at DESC')
    .all(user.id) as unknown as UserAchievement[];

  const active = all.filter((m) => m.status === 'AVAILABLE' || m.status === 'IN_PROGRESS');
  const completed = all.filter((m) => m.status === 'COMPLETED');
  const history = all.filter((m) => m.status === 'CLAIMED' || m.status === 'EXPIRED');

  return {
    active,
    completed,
    history,
    achievements,
    stats: {
      total_completed: all.filter((m) => m.status === 'COMPLETED' || m.status === 'CLAIMED').length,
      total_claimed: all.filter((m) => m.status === 'CLAIMED').length,
      active_count: active.length,
    },
  };
}

/**
 * Server-side order verification for missions.
 * Called automatically when a real order is placed (never on cancelled orders or simulations).
 */
export function evaluateMissionsForOrder(user: UserProfile, order: Order): UserMission[] {
  if (order.status === 'CANCELLED') return [];
  ensurePersonalizedMissions(user);

  const db = getDb();
  const now = new Date().toISOString();
  const rest = db
    .prepare('SELECT cuisine FROM restaurants WHERE id = ?')
    .get(order.restaurant_id) as { cuisine: string } | undefined;
  const orderCuisine = rest?.cuisine || '';

  const priorFromRest = (
    db
      .prepare(
        "SELECT COUNT(*) as cnt FROM orders WHERE user_id = ? AND restaurant_id = ? AND id != ? AND status != 'CANCELLED'"
      )
      .get(user.id, order.restaurant_id, order.id) as { cnt: number }
  ).cnt;

  const activeRows = db
    .prepare(
      "SELECT * FROM user_missions WHERE user_id = ? AND status IN ('AVAILABLE', 'IN_PROGRESS') AND expires_at >= ?"
    )
    .all(user.id, now) as unknown as MissionRow[];

  const updatedMissions: UserMission[] = [];
  const updateStmt = db.prepare(
    'UPDATE user_missions SET progress = ?, status = ?, updated_at = ? WHERE id = ? AND user_id = ?'
  );

  for (const row of activeRows) {
    const m = rowToMission(row);
    let qualifies = false;

    if (m.criteria.type === 'new_restaurant' && priorFromRest === 0) {
      qualifies = true;
    } else if (
      m.criteria.type === 'new_cuisine' &&
      m.criteria.target_cuisine &&
      orderCuisine.toLowerCase().includes(m.criteria.target_cuisine.toLowerCase())
    ) {
      qualifies = true;
    } else if (
      m.criteria.type === 'within_budget' &&
      typeof m.criteria.max_budget === 'number' &&
      order.total <= m.criteria.max_budget
    ) {
      qualifies = true;
    } else if (
      m.criteria.type === 'new_spice' &&
      typeof m.criteria.min_spice === 'number' &&
      order.items.some((i) => i.spice_level >= m.criteria.min_spice!)
    ) {
      qualifies = true;
    } else if (m.criteria.type === 'any_order') {
      qualifies = true;
    }

    if (qualifies) {
      const nextProgress = Math.min(m.target_count, m.progress + 1);
      const nextStatus: MissionStatus = nextProgress >= m.target_count ? 'COMPLETED' : 'IN_PROGRESS';
      updateStmt.run(nextProgress, nextStatus, now, m.id, user.id);
      updatedMissions.push({ ...m, progress: nextProgress, status: nextStatus, updated_at: now });
    }
  }

  return updatedMissions;
}

export function claimMissionReward(
  user: UserProfile,
  missionId: string
): { mission: UserMission; achievement: UserAchievement } {
  const db = getDb();
  const now = new Date().toISOString();

  const row = db
    .prepare('SELECT * FROM user_missions WHERE id = ? AND user_id = ?')
    .get(missionId, user.id) as unknown as MissionRow | undefined;

  if (!row) {
    throw new Error('Mission not found for this user.');
  }
  if (row.status === 'CLAIMED') {
    throw new Error('Mission reward has already been claimed.');
  }
  if (row.status === 'EXPIRED' || row.expires_at < now) {
    throw new Error('Cannot claim an expired mission.');
  }
  if (row.status !== 'COMPLETED') {
    throw new Error('Mission is not completed yet. Complete the required order first.');
  }

  const achId = `ach_${crypto.randomBytes(6).toString('hex')}`;
  db.exec('BEGIN');
  try {
    db.prepare("UPDATE user_missions SET status = 'CLAIMED', updated_at = ? WHERE id = ? AND user_id = ?").run(
      now,
      missionId,
      user.id
    );
    db.prepare(`
      INSERT OR IGNORE INTO user_achievements (id, user_id, badge_name, mission_id, earned_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(achId, user.id, row.badge_name, missionId, now);
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const updatedRow = db
    .prepare('SELECT * FROM user_missions WHERE id = ? AND user_id = ?')
    .get(missionId, user.id) as unknown as MissionRow;
  const achRow = db
    .prepare('SELECT * FROM user_achievements WHERE user_id = ? AND badge_name = ?')
    .get(user.id, row.badge_name) as unknown as UserAchievement;

  return {
    mission: rowToMission(updatedRow),
    achievement: achRow,
  };
}
