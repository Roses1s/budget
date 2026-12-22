import { type FastifyInstance } from 'fastify';
import { buildApp } from '../app.js';
import { openDatabase, type DatabaseContext } from '../db/index.js';
import { runMigrations } from '../db/migrate.js';
import { loadEnv } from '../env.js';
import { type PushPayload, type PushTransport } from '../push/service.js';
import { createUserAccount } from '../services/users.js';

const TEST_VAPID_CONFIG = {
  VAPID_PUBLIC_KEY:
    'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U',
  VAPID_PRIVATE_KEY: 'test-private-key-value-for-unit-tests',
  VAPID_SUBJECT: 'mailto:test@tanyavanya.ru',
};

export interface TestHarnessOptions {
  seedTwoUsers?: boolean;
  withPush?: boolean;
  pushTransport?: PushTransport;
}

export interface TestHarness {
  dbCtx: DatabaseContext;
  db: DatabaseContext['db'];
  app: FastifyInstance;
  sentPushPayloads: PushPayload[];
  getTime: () => number;
  setTime: (timestamp: number) => void;
  advanceTime: (ms: number) => void;
  loginAs: (email: string, password: string, ip?: string) => Promise<string>;
  close: () => Promise<void>;
}

export async function createTestHarness(seedTwoUsers?: boolean): Promise<TestHarness>;
export async function createTestHarness(options?: TestHarnessOptions): Promise<TestHarness>;
export async function createTestHarness(
  seedOrOptions: boolean | TestHarnessOptions = true,
): Promise<TestHarness> {
  const options =
    typeof seedOrOptions === 'boolean' ? { seedTwoUsers: seedOrOptions } : seedOrOptions;
  const seedTwoUsers = options.seedTwoUsers ?? true;
  const withPush = options.withPush ?? Boolean(options.pushTransport);
  const sentPushPayloads: PushPayload[] = [];
  const pushTransport: PushTransport | undefined = withPush
    ? (options.pushTransport ??
      (async (_target, payload) => {
        sentPushPayloads.push(payload);
      }))
    : undefined;

  let currentTime = Date.UTC(2026, 11, 15, 10, 0, 0); // 2026-12-15 10:00 UTC
  const env = loadEnv({
    NODE_ENV: 'test',
    DATABASE_PATH: ':memory:',
    SESSION_TTL_DAYS: '30',
    ...(withPush ? TEST_VAPID_CONFIG : {}),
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
    pushTransport,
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
    db: dbCtx.db,
    app,
    sentPushPayloads,
    getTime: () => currentTime,
    setTime: (timestamp) => {
      currentTime = timestamp;
    },
    advanceTime: (ms) => {
      currentTime += ms;
    },
    loginAs,
    close: async () => {
      await app.close();
      dbCtx.close();
    },
  };
}

/** Seeded RNG for repeatable tests of game code that accepts an injected random source. */
export function createSeededRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

/** Flush promise-based fire-and-forget handlers without relying on a wall-clock sleep. */
export async function flushAsyncTasks(): Promise<void> {
  await new Promise<void>((resolve) => setImmediate(resolve));
}
