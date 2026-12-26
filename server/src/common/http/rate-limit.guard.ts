import {
  CanActivate,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import type { Request, Response } from 'express';
import { isIPv6 } from 'node:net';
import { RedisService } from '../redis/redis.service';

const SIGN_IN = 'signInRateLimit';
const WINDOW_SECONDS = 60;

/** A much lower limit, for routes where someone could guess passwords. */
export const SignInRateLimit = () => SetMetadata(SIGN_IN, true);

/**
 * One IPv6 connection usually has a whole /64 network, so its addresses count
 * as one. Otherwise a new address for every request would avoid the limit.
 */
export function clientNetwork(ip = 'unknown'): string {
  if (!isIPv6(ip) || ip.includes('.')) return ip.replace(/^::ffff:/i, '');
  const [start, end] = ip.split('%')[0].split('::');
  const before = start ? start.split(':') : [];
  const after = end ? end.split(':') : [];
  const zeros = Array<string>(8 - before.length - after.length).fill('0');
  const groups = end === undefined ? before : [...before, ...zeros, ...after];
  return `${groups
    .slice(0, 4)
    .map((group) => parseInt(group, 16).toString(16))
    .join(':')}::/64`;
}

/**
 * Limits the requests of one address per minute, counted in Redis for all API
 * instances together. Without Redis, each instance counts for itself.
 */
@Injectable()
export class RateLimitGuard implements CanActivate {
  private readonly general: number;
  private readonly signIn: number;
  private local = { window: 0, counts: new Map<string, number>() };

  constructor(
    config: ConfigService,
    private readonly reflector: Reflector,
    private readonly redis: RedisService,
  ) {
    // The tests send many requests from one address.
    const isTest = config.get('NODE_ENV') === 'test';
    const read = (name: string, usual: number) =>
      Number(config.get<string>(name) || (isTest ? 0 : usual));
    this.general = read('RATE_LIMIT_PER_MINUTE', 600);
    this.signIn = read('SIGN_IN_LIMIT_PER_MINUTE', 20);
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isSignIn = this.reflector.get<boolean>(SIGN_IN, context.getHandler());
    const limit = isSignIn ? this.signIn : this.general;
    if (!(limit > 0)) return true;

    const http = context.switchToHttp();
    const res = http.getResponse<Response>();
    const seconds = Math.floor(Date.now() / 1000);
    const window = Math.floor(seconds / WINDOW_SECONDS);
    const key = `${isSignIn ? 'sign-in' : 'general'}:${clientNetwork(http.getRequest<Request>().ip)}`;
    const count =
      (await this.countInRedis(`rate:${window}:${key}`)) ??
      this.countHere(window, key);

    res.setHeader('RateLimit-Limit', limit);
    res.setHeader('RateLimit-Remaining', Math.max(0, limit - count));
    if (count <= limit) return true;
    const wait = WINDOW_SECONDS - (seconds % WINDOW_SECONDS);
    res.setHeader('Retry-After', wait);
    throw new HttpException(
      `Too many requests. Try again in ${wait} seconds.`,
      HttpStatus.TOO_MANY_REQUESTS,
    );
  }

  private async countInRedis(key: string): Promise<number | null> {
    const replies = await this.redis.try((redis) =>
      redis
        .multi()
        .incr(key)
        .expire(key, WINDOW_SECONDS * 2)
        .exec(),
    );
    return replies ? Number(replies[0][1]) : null;
  }

  private countHere(window: number, key: string): number {
    if (this.local.window !== window) {
      this.local = { window, counts: new Map() };
    }
    const count = (this.local.counts.get(key) ?? 0) + 1;
    this.local.counts.set(key, count);
    return count;
  }
}
