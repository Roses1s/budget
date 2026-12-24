import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiError, apiFetch } from './api';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('apiFetch', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('returns parsed JSON and includes credentials and Content-Type when body is present', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true }));
    vi.stubGlobal('fetch', fetchMock);

    const result = await apiFetch<{ ok: boolean }>('/api/test', {
      method: 'POST',
      body: JSON.stringify({ hello: 1 }),
    });

    expect(result).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(init.credentials).toBe('include');
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json');
  });

  it('returns undefined on 204 No Content', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(null, { status: 204 })));
    const result = await apiFetch<void>('/api/empty', { method: 'DELETE' });
    expect(result).toBeUndefined();
  });

  it('throws ApiError with server message and code, or fallback message for non-JSON error', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse({ error: 'Нет доступа', code: 'FORBIDDEN' }, 403)),
    );
    await expect(apiFetch('/api/secret')).rejects.toMatchObject({
      name: 'ApiError',
      status: 403,
      message: 'Нет доступа',
      code: 'FORBIDDEN',
    });

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('Bad Gateway', { status: 502 })));
    await expect(apiFetch('/api/down')).rejects.toMatchObject({
      status: 502,
      message: 'Ошибка 502',
    });
  });

  it('throws ApiError(408) on timeout even when an external AbortSignal is provided', async () => {
    const external = new AbortController();
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    const promise = apiFetch('/api/slow', { timeoutMs: 250, signal: external.signal });
    const assertion = expect(promise).rejects.toMatchObject({ status: 408 });
    await vi.advanceTimersByTimeAsync(250);
    await assertion;
    expect(external.signal.aborted).toBe(false);
  });

  it('propagates AbortError (not 408) when external signal aborts or is already aborted', async () => {
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(new DOMException('Aborted', 'AbortError'));
        });
      });
    });
    vi.stubGlobal('fetch', fetchMock);

    // Already aborted before call — fetch must not be called
    const preAborted = new AbortController();
    preAborted.abort();
    await expect(apiFetch('/api/cancel-pre', { signal: preAborted.signal })).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetchMock).not.toHaveBeenCalled();

    // Aborted while in flight
    const inflight = new AbortController();
    const promise = apiFetch('/api/cancel-live', { timeoutMs: 5000, signal: inflight.signal });
    const caught = promise.catch((err) => err);
    inflight.abort();
    const err = await caught;
    expect(err).not.toBeInstanceOf(ApiError);
    expect((err as Error).name).toBe('AbortError');
  });

  it('maps generic network failure to ApiError(0)', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')));
    await expect(apiFetch('/api/offline')).rejects.toMatchObject({
      name: 'ApiError',
      status: 0,
    });
  });

  it('preserves retryAfterSeconds from JSON body or Retry-After header (G-063)', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'Too many', retryAfterSeconds: 42 }), {
            status: 429,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '99' },
          }),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error: 'Slow down' }), {
            status: 429,
            headers: { 'Content-Type': 'application/json', 'Retry-After': '17' },
          }),
        ),
    );

    const err1 = await apiFetch('/api/rate-1').catch((e) => e);
    expect(err1).toBeInstanceOf(ApiError);
    expect((err1 as ApiError).retryAfterSeconds).toBe(42);

    const err2 = await apiFetch('/api/rate-2').catch((e) => e);
    expect(err2).toBeInstanceOf(ApiError);
    expect((err2 as ApiError).retryAfterSeconds).toBe(17);
  });
});
