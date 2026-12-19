import { TargetGuardService } from './target-guard.service';
import {
  isPublicAddress,
  normalizeAllowedHosts,
  normalizeBaseUrl,
} from './target-url';

describe('normalizeBaseUrl', () => {
  it.each([
    ['https://Staging.Example.com/', 'https://staging.example.com'],
    ['https://example.com:443/app/', 'https://example.com/app'],
    ['http://example.com:8080', 'http://example.com:8080'],
    ['https://8.8.8.8', 'https://8.8.8.8'],
  ])('normalizes %s', (input, expected) => {
    expect(normalizeBaseUrl(input)).toBe(expected);
  });

  it.each([
    'not a url',
    'example.com',
    'ftp://example.com',
    'file:///etc/passwd',
    'javascript:alert(1)',
    'https://user:pass@example.com',
    'https://example.com?a=1',
    'https://example.com#x',
    'http://localhost:3000',
    'http://localhost.',
    'http://app.localhost',
    'http://printer.local',
    'http://metadata.google.internal',
    'http://intranet',
    'http://127.0.0.1',
    'http://2130706433',
    'http://0x7f.1',
    'http://0177.0.0.1',
    'http://10.0.0.5',
    'http://172.16.0.1',
    'http://192.168.1.1',
    'http://169.254.169.254/latest/meta-data',
    'http://[::1]',
    'http://[::ffff:127.0.0.1]',
    'http://[fd00::1]',
    'http://[fe80::1]',
  ])('rejects %s', (input) => {
    expect(() => normalizeBaseUrl(input)).toThrow();
  });
});

describe('isPublicAddress', () => {
  it.each(['8.8.8.8', '172.32.0.1', '2606:4700::1111', '2001:4860:4860::8888'])(
    'accepts %s',
    (address) => {
      expect(isPublicAddress(address)).toBe(true);
    },
  );

  it.each([
    '0.0.0.0',
    '100.64.0.1',
    '224.0.0.1',
    '255.255.255.255',
    '::',
    '::ffff:8.8.8.8',
    '64:ff9b::7f00:1',
    '2002:7f00:1::',
    '2001:db8::1',
    'nonsense',
  ])('rejects %s', (address) => {
    expect(isPublicAddress(address)).toBe(false);
  });
});

describe('normalizeAllowedHosts', () => {
  it('lower-cases and removes duplicates', () => {
    expect(
      normalizeAllowedHosts(['API.example.com', 'api.example.com']),
    ).toEqual(['api.example.com']);
  });

  it.each([
    '*.example.com',
    'https://example.com',
    'example.com:80',
    'example.com/a',
    'a@example.com',
    'localhost',
    '10.0.0.1',
    '',
  ])('rejects "%s"', (host) => {
    expect(() => normalizeAllowedHosts([host])).toThrow();
  });
});

describe('TargetGuardService', () => {
  const resolve = jest.fn<Promise<string[]>, [string]>();
  const guard = new TargetGuardService({ resolve });
  const hosts = ['example.com', 'www.example.com'];

  beforeEach(() => resolve.mockReset().mockResolvedValue(['93.184.216.34']));

  it('returns the checked addresses for an allowed public host', async () => {
    const result = await guard.assertAllowed('https://example.com/a', hosts);
    expect(result.addresses).toEqual(['93.184.216.34']);
  });

  it('rejects a host outside the allowlist without resolving it', async () => {
    await expect(
      guard.assertAllowed('https://evil.com', hosts),
    ).rejects.toThrow(/allowed hosts/);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('rejects a host when any of its addresses is private', async () => {
    resolve.mockResolvedValue(['93.184.216.34', '10.0.0.1']);
    await expect(
      guard.assertAllowed('https://example.com', hosts),
    ).rejects.toThrow(/private/);
  });

  it('rejects unresolvable hosts', async () => {
    resolve.mockRejectedValue(new Error('ENOTFOUND'));
    await expect(
      guard.assertAllowed('https://example.com', hosts),
    ).rejects.toThrow(/could not be resolved/);
  });

  it('checks DNS on every call, so a rebound host is caught', async () => {
    await guard.assertAllowed('https://example.com', hosts);
    resolve.mockResolvedValue(['127.0.0.1']);
    await expect(
      guard.assertAllowed('https://example.com', hosts),
    ).rejects.toThrow(/private/);
  });

  it('re-checks redirects, including relative ones', async () => {
    const from = new URL('https://example.com/login');
    const ok = await guard.assertRedirectAllowed(from, '/home', hosts);
    expect(ok.url.href).toBe('https://example.com/home');
    for (const location of [
      'http://169.254.169.254/',
      '//evil.com/',
      'file:///etc/passwd',
    ]) {
      await expect(
        guard.assertRedirectAllowed(from, location, hosts),
      ).rejects.toThrow();
    }
  });
});
