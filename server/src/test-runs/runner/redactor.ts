import { EvidenceCleaner, redactUrl } from '../../common/evidence-cleaner';
import { redactText } from '../../common/redact-text';

const MIN_SECRET_LENGTH = 3;

/** Removes the test account, and anything that looks secret, from evidence. */
export class Redactor {
  private readonly secrets: string[];

  constructor(values: string[]) {
    const forms = values
      .filter((value) => value.length >= MIN_SECRET_LENGTH)
      .flatMap((value) => [
        value,
        encodeURIComponent(value),
        new URLSearchParams({ v: value }).toString().slice(2),
        JSON.stringify(value).slice(1, -1),
        Buffer.from(value).toString('base64'),
      ]);
    // Longest first, so that no part of a longer form is left behind.
    this.secrets = [...new Set(forms)].sort((a, b) => b.length - a.length);
  }

  /** Only the known secrets, for text with a format that must survive. */
  known(text: string): string {
    return this.secrets.reduce(
      (result, secret) => result.replaceAll(secret, '[redacted]'),
      text,
    );
  }

  contains(text: string): boolean {
    return this.secrets.some((secret) => text.includes(secret));
  }

  text(value: string, max = 1000): string {
    const text = redactText(this.known(value)).replaceAll('\0', '');
    return text.length > max ? `${text.slice(0, max)}…` : text;
  }

  url(value: string): string {
    if (!URL.canParse(value)) return this.text(value, 500);
    const [address, query] = redactUrl(new URL(value)).split(/\?(.*)/s);
    // redactUrl has cleaned the query already, parameter by parameter.
    return this.text(address, 500) + (query ? `?${this.known(query)}` : '');
  }

  json(value: unknown, max = 5000): string {
    const cleaned = new EvidenceCleaner().value(value);
    return this.text(JSON.stringify(cleaned, null, 2) ?? '', max);
  }
}
