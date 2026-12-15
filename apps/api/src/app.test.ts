import { describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadEnv } from './env.js';

describe('API health & 404', () => {
  it('returns 200 JSON on GET /api/health', async () => {
    const app = buildApp({ env: loadEnv({ NODE_ENV: 'test' }), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    const body = res.json<{ status: string; version: string }>();
    expect(body.status).toBe('ok');
    expect(body.version).toBe('0.1.0');
    await app.close();
  });

  it('returns 404 JSON on unknown /api/* route', async () => {
    const app = buildApp({ env: loadEnv({ NODE_ENV: 'test' }), logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/unknown' });
    expect(res.statusCode).toBe(404);
    expect(res.json()).toEqual({ error: 'Not Found' });
    await app.close();
  });
});
