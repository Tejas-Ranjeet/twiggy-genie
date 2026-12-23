import 'dotenv/config';
import { getDb } from './db.js';
import { seedDatabase } from './seed.js';

const db = getDb();
const summary = seedDatabase(db);
console.log(
  `Seed complete: ${summary.restaurants} restaurants, ${summary.dishes} dishes, ${summary.validation_errors.length} validation error(s).`
);
