import { buildApp } from './app.js';
import { openDatabase } from './db/index.js';
import { runMigrations } from './db/migrate.js';
import { loadEnv } from './env.js';

const env = loadEnv();
const dbCtx = openDatabase(env.DATABASE_PATH);
runMigrations(dbCtx.db);

const app = buildApp({ env, db: dbCtx.db });

async function shutdown(signal: string): Promise<void> {
  app.log.info({ signal }, 'Shutting down gracefully...');
  try {
    await app.close();
    dbCtx.close();
    process.exit(0);
  } catch (err) {
    app.log.error(err, 'Error during shutdown');
    process.exit(1);
  }
}

process.on('SIGINT', () => {
  void shutdown('SIGINT');
});
process.on('SIGTERM', () => {
  void shutdown('SIGTERM');
});

try {
  await app.listen({ host: env.HOST, port: env.PORT });
} catch (err) {
  app.log.error(err);
  dbCtx.close();
  process.exit(1);
}
