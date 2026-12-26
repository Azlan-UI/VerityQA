import {
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { errors, jwtVerify, type JWTVerifyGetKey } from 'jose';

/** Google's public keys. Tests put their own here. */
export const GOOGLE_KEYS = Symbol('GOOGLE_KEYS');

export interface GoogleIdentity {
  id: string;
  email: string;
  name: string;
  /**
   * Google runs the mailbox, so the person has the address today. For others,
   * Google only knows that they had it once.
   */
  ownsMailbox: boolean;
}

/** Checks the signed statement of Google about who somebody is. */
@Injectable()
export class GoogleIdentityService {
  readonly clientId: string | null;

  constructor(
    config: ConfigService,
    @Inject(GOOGLE_KEYS) private readonly keys: JWTVerifyGetKey,
  ) {
    this.clientId = config.get<string>('GOOGLE_CLIENT_ID')?.trim() || null;
  }

  async verify(credential: string, nonce: string): Promise<GoogleIdentity> {
    if (!this.clientId) {
      throw new NotFoundException('Signing in with Google is not set up');
    }
    const claims = await this.readClaims(credential, this.clientId);
    const { sub, email, email_verified, hd, name } = claims;
    if (
      typeof sub !== 'string' ||
      typeof email !== 'string' ||
      claims.nonce !== nonce
    ) {
      throw new UnauthorizedException('Google did not confirm who you are');
    }
    if (email_verified !== true || email.length > 255) {
      throw new UnauthorizedException(
        'Google has not confirmed your email address',
      );
    }
    const address = email.toLowerCase();
    const shownName = typeof name === 'string' ? name.trim() : '';
    return {
      id: sub,
      email: address,
      name: (shownName || address.split('@')[0]).slice(0, 120),
      ownsMailbox: address.endsWith('@gmail.com') || typeof hd === 'string',
    };
  }

  private async readClaims(credential: string, audience: string) {
    try {
      const { payload } = await jwtVerify(credential, this.keys, {
        algorithms: ['RS256'],
        issuer: ['https://accounts.google.com', 'accounts.google.com'],
        // Without this, a token for any other website would be accepted.
        audience,
        requiredClaims: ['sub', 'email', 'exp'],
        maxTokenAge: '10m',
        clockTolerance: 60,
      });
      return payload;
    } catch (error) {
      if (
        error instanceof errors.JOSEError &&
        !(error instanceof errors.JWKSTimeout)
      ) {
        throw new UnauthorizedException('Google did not confirm who you are');
      }
      throw new ServiceUnavailableException(
        'Google does not answer. Try again later, or use your password',
      );
    }
  }
}
