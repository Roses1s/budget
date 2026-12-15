import { type FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { openDatabase, type DatabaseContext } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { loadEnv } from '../env.js';
import { createUserAccount } from '../services/users.js';

export interface TestHarness {
  dbCtx: DatabaseContext;
  app: FastifyInstance;
  getTime: () => number;
  advanceTime: (ms: number) => void;
  loginAs: (email: string, password: string, ip?: string) => Promise<string>;
  close: () => Promise<void>;
}

export async function createTestHarness(seedTwoUsers = true): Promise<TestHarness> {
  let currentTime = Date.UTC(2026, 11, 15, 10, 0, 0); // 2026-12-15 10:00 UTC
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    SESSION_TTL_DAYS: '30',
  });

  const dbCtx = openDatabase(':memory:');
  runMigrations(dbCtx.db);

  if (seedTwoUsers) {
    await createUserAccount(dbCtx.db, {
      email: 'vanya@tanyavanya.ru',
      name: 'Ваня',
      password: 'Password123!',
      avatarColor: '#2563eb',
    });
    await createUserAccount(dbCtx.db, {
      email: 'tanya@tanyavanya.ru',
      name: 'Таня',
      password: 'Password456!',
      avatarColor: '#db2777',
    });
  }

  const app = buildApp({
    env,
    db: dbCtx.db,
    logger: false,
    now: () => currentTime,
  });

  const loginAs = async (email: string, password: string, ip = '127.0.0.1'): Promise<string> => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/auth/login',
      remoteAddress: ip,
      payload: { email, password },
    });
    if (res.statusCode !== 200) {
      throw new Error(`Expected login 200, got ${res.statusCode}: ${res.body}`);
    }
    const setCookie = res.headers['set-cookie'];
    const raw = Array.isArray(setCookie) ? setCookie[0] : setCookie;
    if (!raw) throw new Error('Missing Set-Cookie header on login');
    return raw.split(';')[0] ?? '';
  };

  return {
    dbCtx,
    app,
    getTime: () => currentTime,
    advanceTime: (ms: number) => {
      currentTime += ms;
    },
    loginAs,
    close: async () => {
      await app.close();
      dbCtx.close();
    },
  };
}
