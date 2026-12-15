import { type IncomingHttpHeaders } from 'node:http';
import { SESSION_COOKIE_NAME } from '../plugins/auth.js';

export function normalizeOrigin(rawUrl: string): string {
  try {
    return new URL(rawUrl).origin;
  } catch {
    return rawUrl.replace(/\/+$/, '');
  }
}

function extractOriginFromHeader(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  if (!first) return null;
  try {
    return new URL(first).origin;
  } catch {
    return null;
  }
}

function getHeaderString(value: string | string[] | undefined): string | null {
  const first = Array.isArray(value) ? value[0] : value;
  return typeof first === 'string' && first.length > 0 ? first : null;
}

/**
 * Strict Origin / CSRF validation for state-changing HTTP requests (POST/PUT/PATCH/DELETE)
 * in production. Allows requests whose Origin (or fallback Referer) matches APP_ORIGIN.
 */
export function isAllowedHttpOrigin(headers: IncomingHttpHeaders, allowedOrigin: string): boolean {
  const expected = normalizeOrigin(allowedOrigin);

  const secFetchSite = getHeaderString(headers['sec-fetch-site']);
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const originHeader = getHeaderString(headers.origin);
  if (originHeader !== null) {
    return originHeader === expected;
  }

  const refererOrigin = extractOriginFromHeader(headers.referer);
  if (refererOrigin !== null) {
    return refererOrigin === expected;
  }

  // If a session cookie is attached without Origin/Referer, only allow explicit same-origin fetches.
  const cookieHeader = getHeaderString(headers.cookie);
  const hasSessionCookie = cookieHeader?.includes(`${SESSION_COOKIE_NAME}=`) ?? false;
  if (hasSessionCookie) {
    return secFetchSite === 'same-origin';
  }

  return true;
}

/**
 * Strict Origin validation for WebSocket (/api/ws) upgrades in production.
 * Browsers and installed PWAs always send the Origin header on WS handshakes.
 */
export function isAllowedWsOrigin(
  originHeader: string | string[] | undefined,
  allowedOrigin: string,
): boolean {
  const origin = getHeaderString(originHeader);
  if (!origin) return false;
  return origin === normalizeOrigin(allowedOrigin);
}
