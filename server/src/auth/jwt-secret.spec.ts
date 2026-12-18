import { ConfigService } from '@nestjs/config';
import { getJwtSecret } from './jwt-secret';

const configWith = (values: Record<string, string | undefined>) =>
  ({ get: (key: string) => values[key] }) as unknown as ConfigService;

describe('getJwtSecret', () => {
  it('returns a configured secret of sufficient length', () => {
    const secret = 'x'.repeat(40);
    expect(getJwtSecret(configWith({ JWT_SECRET: secret }))).toBe(secret);
  });

  it('refuses to start without a secret outside test', () => {
    expect(() => getJwtSecret(configWith({ NODE_ENV: 'development' }))).toThrow(
      /JWT_SECRET/,
    );
  });

  it('rejects a short secret even in test', () => {
    expect(() =>
      getJwtSecret(configWith({ NODE_ENV: 'test', JWT_SECRET: 'short' })),
    ).toThrow(/at least 32/);
  });

  it('uses a test-only secret when none is set in test', () => {
    expect(getJwtSecret(configWith({ NODE_ENV: 'test' }))).toMatch(/test-only/);
  });
});
