import { unzipSync, zipSync } from 'fflate';
import { isSecretName } from '../../common/evidence-cleaner';
import type { Redactor } from './redactor';

const IMAGE = /\.(jpe?g|png)$/i;
const EVENTS = /\.(trace|network|stacks)$/i;
/** The trace viewer finds frames and steps by these, so they must survive. */
const REFERENCES = /^(sha1|callId|parentId|pageId|contextId|guid|type)$/;
/** Names of pictures have an @, so they look like email addresses. */
const PICTURE = /^(screencast|resources)\/(page@)?[\w-]+\.(jpe?g|png)$/;

/**
 * Removes secrets from a Playwright trace. Files it does not know, such as
 * copies of responses, are left out rather than kept unchecked.
 */
export function cleanTrace(zip: Buffer, redactor: Redactor): Buffer {
  const cleaned: Record<string, Uint8Array> = {};
  for (const [name, content] of Object.entries(unzipSync(zip))) {
    if (IMAGE.test(name)) cleaned[name] = content;
    if (!EVENTS.test(name)) continue;
    const lines = Buffer.from(content)
      .toString('utf8')
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.stringify(clean(JSON.parse(line), redactor)));
    cleaned[name] = Buffer.from(lines.join('\n'));
  }
  return Buffer.from(zipSync(cleaned));
}

function clean(value: unknown, redactor: Redactor, name = ''): unknown {
  if (typeof value === 'string') {
    if (REFERENCES.test(name)) return value;
    if (name === 'file' && PICTURE.test(value)) return value;
    if (isSecretName(name)) return '[redacted]';
    return /^https?:/.test(value)
      ? redactor.url(value)
      : redactor.text(value, 20_000);
  }
  if (Array.isArray(value)) {
    return value.map((item) => clean(item, redactor, name));
  }
  if (typeof value === 'object' && value !== null) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [
        key,
        clean(item, redactor, key),
      ]),
    );
  }
  return value;
}
