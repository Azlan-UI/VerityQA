import { BadRequestException } from '@nestjs/common';
import { BlockList, isIP } from 'node:net';

const blockedV4 = new BlockList();
for (const [net, prefix] of [
  ['0.0.0.0', 8],
  ['10.0.0.0', 8],
  ['100.64.0.0', 10], // carrier-grade NAT
  ['127.0.0.0', 8],
  ['169.254.0.0', 16], // link-local, cloud metadata
  ['172.16.0.0', 12],
  ['192.0.0.0', 24],
  ['192.0.2.0', 24],
  ['192.88.99.0', 24],
  ['192.168.0.0', 16],
  ['198.18.0.0', 15],
  ['198.51.100.0', 24],
  ['203.0.113.0', 24],
  ['224.0.0.0', 4],
  ['240.0.0.0', 4],
] as const) {
  blockedV4.addSubnet(net, prefix, 'ipv4');
}

// Only global unicast IPv6 is allowed. That already excludes loopback,
// unique-local, link-local, IPv4-mapped and NAT64 addresses.
const globalV6 = new BlockList();
globalV6.addSubnet('2000::', 3, 'ipv6');
const blockedV6 = new BlockList();
for (const [net, prefix] of [
  ['2001::', 23], // protocol assignments, Teredo
  ['2001:db8::', 32], // documentation
  ['2002::', 16], // 6to4 can embed a private IPv4 address
  ['3fff::', 20], // documentation
] as const) {
  blockedV6.addSubnet(net, prefix, 'ipv6');
}

export function isPublicAddress(address: string): boolean {
  switch (isIP(address)) {
    case 4:
      return !blockedV4.check(address, 'ipv4');
    case 6:
      return (
        globalV6.check(address, 'ipv6') && !blockedV6.check(address, 'ipv6')
      );
    default:
      return false;
  }
}

const LOCAL_SUFFIXES = ['localhost', 'local', 'internal', 'lan', 'home.arpa'];
const LABEL = /^[a-z0-9_]([a-z0-9_-]{0,61}[a-z0-9_])?$/;

/** Returns a parsed URL's hostname after static checks (no DNS). */
export function targetHostname(url: URL): string {
  const hostname = url.hostname.replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (isIP(hostname)) {
    if (!isPublicAddress(hostname)) {
      throw new BadRequestException(
        `${hostname} is a private or reserved address and cannot be tested`,
      );
    }
    return hostname;
  }
  const isLocal = LOCAL_SUFFIXES.some(
    (suffix) => hostname === suffix || hostname.endsWith(`.${suffix}`),
  );
  if (isLocal || !hostname.includes('.')) {
    throw new BadRequestException(
      `${hostname} is a local host and cannot be tested from the server`,
    );
  }
  if (
    hostname.length > 253 ||
    !hostname.split('.').every((label) => LABEL.test(label))
  ) {
    throw new BadRequestException(`${hostname} is not a valid hostname`);
  }
  return hostname;
}

/** Parses an http(s) URL and rejects unsafe forms. */
export function parseTargetUrl(value: string, base?: URL): URL {
  let url: URL;
  try {
    url = new URL(value, base);
  } catch {
    throw new BadRequestException('URL is malformed');
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new BadRequestException('URL must use http or https');
  }
  if (url.username || url.password) {
    throw new BadRequestException(
      'URL must not contain a username or password',
    );
  }
  targetHostname(url);
  return url;
}

/** Validates a base URL and returns one canonical form for storage. */
export function normalizeBaseUrl(value: string): string {
  const url = parseTargetUrl(value.trim());
  if (url.search || url.hash) {
    throw new BadRequestException(
      'Base URL must not contain a query string or fragment',
    );
  }
  return url.origin + url.pathname.replace(/\/+$/, '');
}

/** Validates exact hostnames (no scheme, port, path or wildcard). */
export function normalizeAllowedHosts(values: string[]): string[] {
  const hosts = values.map((value) => {
    const host = value.trim();
    if (!/^[^\s/\\:@?#[\]*]+$/.test(host)) {
      throw new BadRequestException(
        `"${host}" must be a hostname only, such as staging.example.com`,
      );
    }
    return targetHostname(parseTargetUrl(`http://${host}`));
  });
  return [...new Set(hosts)];
}
