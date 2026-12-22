export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
    public readonly retryAfterSeconds?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface ApiFetchOptions extends RequestInit {
  /** Request timeout in ms (default 12_000). Set 0 to disable. */
  timeoutMs?: number;
}

const DEFAULT_TIMEOUT_MS = 12_000;

function isAbortError(err: unknown): boolean {
  return (
    (typeof DOMException !== 'undefined' &&
      err instanceof DOMException &&
      err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

function createAbortError(): Error {
  return typeof DOMException !== 'undefined'
    ? new DOMException('The operation was aborted.', 'AbortError')
    : Object.assign(new Error('The operation was aborted.'), { name: 'AbortError' });
}

export async function apiFetch<T>(path: string, init?: ApiFetchOptions): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: externalSignal, ...restInit } = init ?? {};

  const useTimeout = timeoutMs > 0;
  let controller: AbortController | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;
  let onExternalAbort: (() => void) | null = null;

  if (externalSignal?.aborted) {
    throw createAbortError();
  }

  if (useTimeout) {
    controller = new AbortController();
    if (externalSignal) {
      onExternalAbort = () => {
        if (timeoutId) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        controller?.abort();
      };
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
    timeoutId = setTimeout(() => {
      timedOut = true;
      controller?.abort();
    }, timeoutMs);
  }

  let response: Response;
  try {
    response = await fetch(path, {
      credentials: 'include',
      ...restInit,
      signal: controller ? controller.signal : externalSignal,
      headers: {
        ...(restInit.body ? { 'Content-Type': 'application/json' } : {}),
        ...restInit.headers,
      },
    });
  } catch (err) {
    if (externalSignal?.aborted) {
      throw createAbortError();
    }
    if (timedOut) {
      throw new ApiError(
        408,
        'Сервер не ответил вовремя. Проверьте интернет и попробуйте ещё раз.',
      );
    }
    if (isAbortError(err)) {
      throw err;
    }
    throw new ApiError(0, 'Нет связи с сервером. Проверьте подключение к интернету.');
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
    if (externalSignal && onExternalAbort) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }

  if (!response.ok) {
    let message = `Ошибка ${response.status}`;
    let code: string | undefined;
    let retryAfterSeconds: number | undefined;
    try {
      const data = (await response.json()) as {
        error?: string;
        code?: string;
        retryAfterSeconds?: unknown;
      };
      if (data.error) message = data.error;
      if (typeof data.code === 'string') code = data.code;
      if (
        typeof data.retryAfterSeconds === 'number' &&
        Number.isFinite(data.retryAfterSeconds) &&
        data.retryAfterSeconds > 0
      ) {
        retryAfterSeconds = data.retryAfterSeconds;
      }
    } catch {
      // Fallback to status text
    }
    if (retryAfterSeconds === undefined) {
      const headerVal = response.headers.get('Retry-After');
      if (headerVal && /^\d+$/.test(headerVal.trim())) {
        const parsed = Number(headerVal.trim());
        if (Number.isFinite(parsed) && parsed > 0) {
          retryAfterSeconds = parsed;
        }
      }
    }
    throw new ApiError(response.status, message, code, retryAfterSeconds);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
