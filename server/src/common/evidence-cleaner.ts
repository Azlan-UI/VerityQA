import { SENSITIVE_KEY_PATTERN } from './sensitive-keys';

const MAX_DEPTH = 16;
const MAX_TEXT = 2000;
const REDACTED = '[redacted]';
const TRUNCATED = '[truncated]';

/** Secret-looking names that appear in API files but not in our own data. */
const EXTRA_SECRET_NAMES =
  /(pwd|passphrase|passcode|session|signature|(access|private|client|auth)[-_]?key|^(x-)?auth$|^otp$|^pin$)/i;
/** Secret-looking values, whatever they are called. */
const SECRET_VALUE =
  /^(bearer|basic|digest)\s+\S|^eyJ[\w-]+\.[\w-]+\.|^(sk|pk|rk)[-_](live|test)[-_]|^gh[pousr]_|^AKIA[0-9A-Z]{16}/i;
/** Schema keywords whose content is data rather than a schema. */
const VALUE_KEYWORDS = new Set([
  'example',
  'examples',
  'default',
  'const',
  'enum',
]);
/** Schema keywords whose keys are names chosen by the API's author. */
const NAME_MAPS = new Set(['properties', 'patternProperties', '$defs']);

export type Json = Record<string, unknown>;

export const isObject = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const isSecretName = (name: string) =>
  SENSITIVE_KEY_PATTERN.test(name) || EXTRA_SECRET_NAMES.test(name);

/** Trims text to a length and drops characters PostgreSQL JSON rejects. */
export function cleanText(value: unknown, max: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const text = value
    .slice(0, max)
    .replaceAll('\0', '')
    .replace(/\p{Surrogate}/gu, '\uFFFD')
    .trim();
  return text || undefined;
}

/** Like cleanText, but hides text that looks like a secret. */
export const cleanEvidence = (value: unknown, max: number) => {
  const text = cleanText(value, max);
  return text && SECRET_VALUE.test(text) ? REDACTED : text;
};

/** Hides the values of secret-looking query parameters. */
export function redactUrl(url: URL): string {
  const copy = new URL(url);
  for (const [name, value] of [...copy.searchParams]) {
    if (isSecretName(name) || SECRET_VALUE.test(value)) {
      copy.searchParams.set(name, 'redacted');
    }
  }
  return copy.href;
}

/**
 * Copies values out of an imported file for storage: secrets redacted, local
 * $refs inlined, and size bounded. One instance covers one endpoint, so its
 * budget caps how much a single endpoint can store.
 */
export class EvidenceCleaner {
  private budget = 3000;

  constructor(private readonly root: unknown = {}) {}

  /** Follows local "#/..." references. Others are never fetched. */
  resolve(value: unknown): unknown {
    let current = value;
    for (let hops = 0; hops < 10; hops += 1) {
      if (!isObject(current) || typeof current.$ref !== 'string') break;
      const target = this.lookup(current.$ref);
      if (target === undefined) break;
      current = target;
    }
    return current;
  }

  /** Cleans sample data, such as an example request body. */
  value(input: unknown, secret = false, depth = 0): unknown {
    if (input === null || input === undefined) return input;
    if (this.exhausted(depth)) return TRUNCATED;
    if (Array.isArray(input)) {
      return input.map((item) => this.value(item, secret, depth + 1));
    }
    if (isObject(input)) {
      return this.mapObject(input, (key, item) =>
        this.value(item, secret || isSecretName(key), depth + 1),
      );
    }
    return secret ? REDACTED : this.scalar(input);
  }

  /**
   * Cleans a JSON schema. A property named "password" keeps its definition,
   * but its examples and defaults are redacted.
   */
  schema(
    input: unknown,
    secret = false,
    depth = 0,
    refs: string[] = [],
  ): unknown {
    if (input === null || input === undefined) return input;
    if (this.exhausted(depth)) return TRUNCATED;
    if (Array.isArray(input)) {
      return input.map((item) => this.schema(item, secret, depth + 1, refs));
    }
    if (!isObject(input)) return this.scalar(input);

    const ref = input.$ref;
    if (typeof ref === 'string') {
      const target = refs.includes(ref) ? undefined : this.lookup(ref);
      // A recursive or external reference stays as a pointer.
      if (target === undefined) return { $ref: this.scalar(ref) };
      return this.schema(target, secret, depth + 1, [...refs, ref]);
    }

    return this.mapObject(input, (key, item) => {
      if (VALUE_KEYWORDS.has(key)) return this.value(item, secret, depth + 1);
      if (NAME_MAPS.has(key) && isObject(item)) {
        return this.mapObject(item, (name, property) =>
          this.schema(property, secret || isSecretName(name), depth + 1, refs),
        );
      }
      return this.schema(item, secret, depth + 1, refs);
    });
  }

  private mapObject(
    input: Json,
    map: (key: string, value: unknown) => unknown,
  ): Json {
    return Object.fromEntries(
      Object.entries(input).map(([key, item]) => [
        cleanText(key, 200) ?? '',
        map(key, item),
      ]),
    );
  }

  private scalar(input: unknown): unknown {
    if (typeof input !== 'string') return input;
    if (SECRET_VALUE.test(input)) return REDACTED;
    return cleanText(input, MAX_TEXT) ?? '';
  }

  private exhausted(depth: number): boolean {
    this.budget -= 1;
    return depth > MAX_DEPTH || this.budget < 0;
  }

  private lookup(ref: string): unknown {
    if (!ref.startsWith('#/')) return undefined;
    let current: unknown = this.root;
    for (const part of ref.slice(2).split('/')) {
      const key = safeDecode(part).replaceAll('~1', '/').replaceAll('~0', '~');
      if (typeof current !== 'object' || current === null) return undefined;
      if (!Object.hasOwn(current, key)) return undefined;
      current = (current as Json)[key];
    }
    return current;
  }
}

function safeDecode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
