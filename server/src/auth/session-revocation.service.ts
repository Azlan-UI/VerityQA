import { Injectable } from '@nestjs/common';
import { RedisService } from '../common/redis/redis.service';

const key = (tokenId: string) => `signed-out:${tokenId}`;

/**
 * Tokens that were signed out before they expired, shared by all API instances.
 * Without Redis nothing can be remembered, and a token lasts until it expires.
 */
@Injectable()
export class SessionRevocation {
  constructor(private readonly redis: RedisService) {}

  /** Remembered only until the token would have expired anyway. */
  async revoke(tokenId: string, expiresAt: number): Promise<void> {
    const seconds = Math.ceil(expiresAt - Date.now() / 1000);
    if (seconds <= 0) return;
    await this.redis.try((redis) => redis.set(key(tokenId), 1, 'EX', seconds));
  }

  async isRevoked(tokenId: string): Promise<boolean> {
    const found = await this.redis.try((redis) => redis.exists(key(tokenId)));
    return found === 1;
  }
}
