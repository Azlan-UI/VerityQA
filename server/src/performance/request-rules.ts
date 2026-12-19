import { pathMatches } from '../common/endpoint-path';
import { SENSITIVE_KEY_PATTERN } from '../common/sensitive-keys';
import type { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { HttpMethod } from '../database/entities/api-endpoint.enums';
import type { LoadRequest } from '../database/entities/performance-run.entity';
import { ACCOUNT_INPUTS, SAFE_PATH } from '../test-cases/plan-rules';

const PLACEHOLDER = /\{\{\s*([^{}]*?)\s*\}\}/g;

/**
 * Returns the request that will be sent, or why it cannot be. Only the
 * sign-in may use the test account, and no request may contain a secret.
 */
export function checkRequest(
  { url, body }: { url: string; body?: string | null },
  endpoint: Pick<ApiEndpoint, 'id' | 'method' | 'path'>,
  isSignIn: boolean,
): { request: LoadRequest } | { problem: string } {
  const { id, method, path } = endpoint;
  const text = method === HttpMethod.GET ? null : body?.trim() || null;
  const problem =
    findUrlProblem(url, path) ?? (text && findBodyProblem(text, isSignIn));
  if (problem) return { problem: `${method} ${path}: ${problem}` };
  return { request: { endpointId: id, method, path, url, body: text } };
}

function findUrlProblem(url: string, template: string): string | null {
  if (!SAFE_PATH.test(url)) return 'the address must begin with a single /';
  if (/[{}]/.test(url)) return 'replace the {…} in the address with a value';
  const [path, query = ''] = url.split(/\?(.*)/s);
  if (url.includes('#') || /\/\.{1,2}(\/|$)/.test(path)) {
    return 'the address has parts that are not allowed';
  }
  if (!pathMatches(template, path)) {
    return 'the address does not belong to this endpoint';
  }
  const secret = [...new URLSearchParams(query).keys()].find((name) =>
    SENSITIVE_KEY_PATTERN.test(name),
  );
  return secret ? `"${secret}" in the address looks like a secret` : null;
}

function findBodyProblem(text: string, isSignIn: boolean): string | null {
  for (const [, name] of text.matchAll(PLACEHOLDER)) {
    if (!ACCOUNT_INPUTS.includes(name)) return `{{${name}}} is not known`;
    if (!isSignIn) return `{{${name}}} only works in the sign-in`;
  }
  let content: unknown;
  try {
    content = JSON.parse(text);
  } catch {
    return 'the body is not valid JSON';
  }
  const secret = findWrittenSecret(content);
  return secret
    ? `"${secret}" looks like a secret. Use the test account to sign in instead`
    : null;
}

/** Finds a secret-looking field whose value is not a placeholder. */
function findWrittenSecret(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  for (const [key, item] of Object.entries(value) as [string, unknown][]) {
    const found = findWrittenSecret(item);
    if (found) return found;
    if (
      SENSITIVE_KEY_PATTERN.test(key) &&
      (typeof item === 'number' ||
        (typeof item === 'string' &&
          item.replace(PLACEHOLDER, '').trim() !== ''))
    ) {
      return key;
    }
  }
  return null;
}
