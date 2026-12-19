/** Matches object keys that usually hold secrets. */
export const SENSITIVE_KEY_PATTERN =
  /(password|pass(word)?hash|token|refresh|jwt|secret|authorization|cookie|api[-_]?key|credential)/i;

/** Returns the first key, at any depth, that looks like it holds a secret. */
export function findSensitiveKey(value: unknown): string | null {
  if (!value || typeof value !== 'object') return null;
  for (const [key, nested] of Object.entries(value)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) return key;
    const found = findSensitiveKey(nested);
    if (found) return found;
  }
  return null;
}
