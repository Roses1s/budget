export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
    public readonly code?: string,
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

export async function apiFetch<T>(path: string, init?: ApiFetchOptions): Promise<T> {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, signal: externalSignal, ...restInit } = init ?? {};

  let controller: AbortController | null = null;
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  let timedOut = false;

  if (timeoutMs > 0 && !externalSignal) {
    controller = new AbortController();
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
      signal: externalSignal ?? controller?.signal,
      headers: {
        ...(restInit.body ? { 'Content-Type': 'application/json' } : {}),
        ...restInit.headers,
      },
    });
  } catch (err) {
    if (timedOut) {
      throw new ApiError(
        408,
        'Сервер не ответил вовремя. Проверьте интернет и попробуйте ещё раз.',
      );
    }
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new ApiError(0, 'Нет связи с сервером. Проверьте подключение к интернету.');
  } finally {
    if (timeoutId) clearTimeout(timeoutId);
  }

  if (!response.ok) {
    let message = `Ошибка ${response.status}`;
    let code: string | undefined;
    try {
      const data = (await response.json()) as { error?: string; code?: string };
      if (data.error) message = data.error;
      if (typeof data.code === 'string') code = data.code;
    } catch {
      // Fallback to status text
    }
    throw new ApiError(response.status, message, code);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}
