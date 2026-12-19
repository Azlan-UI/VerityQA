import { HttpMethod } from '../database/entities/api-endpoint.enums';

const MAX_PATH = 1024;

export const toHttpMethod = (method: string): HttpMethod | undefined =>
  Object.values(HttpMethod).find(
    (value) => String(value) === method.toUpperCase(),
  );

/** Matches the unique index: /users/{id} and /users/{userId} are the same. */
export const endpointKey = (endpoint: { method: string; path: string }) =>
  `${endpoint.method} ${endpoint.path.replace(/\{[^{}]*\}/g, '{}')}`;

/** Whether a real path such as /users/7 belongs to /users/{id}. */
export function pathMatches(template: string, path: string): boolean {
  const pattern = template
    .split(/\{[^{}]*\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]+');
  return new RegExp(`^${pattern}$`).test(path);
}

/** Returns null when the path cannot be stored. */
export function normalizePath(path: string): string | null {
  const text = `/${path}`
    .replace(/[?#].*$/s, '')
    .replace(/\/{2,}/g, '/')
    .replaceAll('\0', '')
    .replace(/\p{Surrogate}/gu, '\uFFFD');
  return text.length > MAX_PATH ? null : text;
}

/**
 * Makes a full path relative to the environment it belongs to, because an
 * environment's base URL can already include a prefix such as /v1.
 * Without a host, any environment's prefix can match.
 */
export function relativeToBase(
  path: string,
  host: string | null,
  baseUrls: string[],
): string {
  for (const base of baseUrls) {
    const url = new URL(base);
    const prefix = url.pathname.replace(/\/+$/, '');
    if (!prefix || (host !== null && url.host !== host)) continue;
    if (path === prefix) return '/';
    if (path.startsWith(`${prefix}/`)) return path.slice(prefix.length);
  }
  return path;
}
