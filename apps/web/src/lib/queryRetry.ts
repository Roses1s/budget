import { ApiError } from './api';

/**
 * Decides whether TanStack Query should retry a failed request.
 * Never retries 4xx client errors (400/401/403/404/409/429), except 408 Request Timeout.
 * Retries transient network errors (status 0), 408 timeouts, and 5xx server errors up to `maxRetries`.
 */
export function shouldRetryQuery(failureCount: number, error: unknown, maxRetries = 2): boolean {
  if (failureCount >= maxRetries) return false;
  if (error instanceof ApiError) {
    if (error.status >= 400 && error.status < 500 && error.status !== 408) {
      return false;
    }
  }
  return true;
}
