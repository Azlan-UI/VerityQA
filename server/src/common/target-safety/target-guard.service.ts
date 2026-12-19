import { BadRequestException, Injectable } from '@nestjs/common';
import { HostResolver } from './host-resolver';
import { isPublicAddress, parseTargetUrl, targetHostname } from './target-url';

export interface CheckedTarget {
  url: URL;
  /**
   * The public addresses that were checked. Connect to one of these rather
   * than resolving the name again, or DNS rebinding can bypass the check.
   */
  addresses: string[];
}

/**
 * SSRF gate for every outgoing request to a target. Call assertAllowed
 * before each request and assertRedirectAllowed before following a redirect.
 */
@Injectable()
export class TargetGuardService {
  constructor(private readonly resolver: HostResolver) {}

  async assertAllowed(
    target: string | URL,
    allowedHosts: string[],
  ): Promise<CheckedTarget> {
    const url = parseTargetUrl(String(target));
    const hostname = targetHostname(url);
    if (!allowedHosts.includes(hostname)) {
      throw new BadRequestException(
        `${hostname} is not in this connection's allowed hosts`,
      );
    }

    let addresses: string[];
    try {
      addresses = await this.resolver.resolve(hostname);
    } catch {
      addresses = [];
    }
    if (addresses.length === 0) {
      throw new BadRequestException(`${hostname} could not be resolved`);
    }
    // One private address is enough to refuse: the client may pick any.
    if (!addresses.every(isPublicAddress)) {
      throw new BadRequestException(
        `${hostname} resolves to a private or reserved address and cannot be tested`,
      );
    }
    return { url, addresses };
  }

  async assertRedirectAllowed(
    from: URL,
    location: string,
    allowedHosts: string[],
  ): Promise<CheckedTarget> {
    return this.assertAllowed(parseTargetUrl(location, from), allowedHosts);
  }
}
