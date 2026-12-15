import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { loadEnv } from '../env.js';
import { openDatabase, type AppDb } from './index.js';
import { seedDefaultCategories } from './seed.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Works both from src/db/migrate.ts and compiled dist/db/migrate.js
const DEFAULT_MIGRATIONS_DIR = path.resolve(__dirname, '../../drizzle');

export function runMigrations(db: AppDb, migrationsFolder = DEFAULT_MIGRATIONS_DIR): void {
  migrate(db, { migrationsFolder });
  seedDefaultCategories(db);
}

const isDirectRun =
  process.argv[1] !== undefined && path.resolve(process.argv[1]) === path.resolve(__filename);

if (isDirectRun) {
  const env = loadEnv();
  const ctx = openDatabase(env.DATABASE_PATH);
  try {
    runMigrations(ctx.db);
    console.log(`[migrate] Migrations & default categories applied to ${env.DATABASE_PATH}`);
  } finally {
    ctx.close();
  }
}
