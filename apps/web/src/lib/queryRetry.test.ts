import { describe, expect, it } from 'vitest';
import { ApiError } from './api';
import { shouldRetryQuery } from './queryRetry';

describe('shouldRetryQuery', () => {
  it('never retries 4xx client errors except 408 Request Timeout', () => {
    for (const status of [400, 401, 403, 404, 409, 422, 429]) {
      expect(shouldRetryQuery(0, new ApiError(status, 'client error'))).toBe(false);
    }
    expect(shouldRetryQuery(0, new ApiError(408, 'timeout'))).toBe(true);
    expect(shouldRetryQuery(1, new ApiError(408, 'timeout'))).toBe(true);
    expect(shouldRetryQuery(2, new ApiError(408, 'timeout'))).toBe(false);
  });

  it('retries transient network errors (status 0) and 5xx up to maxRetries', () => {
    for (const err of [
      new ApiError(0, 'offline'),
      new ApiError(500, 'internal'),
      new ApiError(503, 'unavailable'),
      new Error('network down'),
    ]) {
      expect(shouldRetryQuery(0, err, 2)).toBe(true);
      expect(shouldRetryQuery(1, err, 2)).toBe(true);
      expect(shouldRetryQuery(2, err, 2)).toBe(false);
    }

    expect(shouldRetryQuery(0, new ApiError(0, 'offline'), 1)).toBe(true);
    expect(shouldRetryQuery(1, new ApiError(0, 'offline'), 1)).toBe(false);
  });
});
