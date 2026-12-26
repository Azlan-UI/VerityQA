import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { User } from '../../database/entities/user.entity';
import { UserStatus } from '../../database/entities/user-status.enum';
import { AuthUser } from '../auth.types';
import { readSessionCookie } from '../session-cookie';
import { getJwtSecret, JWT_ALGORITHM } from '../jwt-secret';
import { SessionRevocation } from '../session-revocation.service';

export interface JwtPayload {
  /** Missing in tokens from before sessions could be ended. */
  jti?: string;
  iat: number;
  exp: number;
  sub: string;
  email: string;
  role: string;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    configService: ConfigService,
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly revocation: SessionRevocation,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromExtractors([
        ExtractJwt.fromAuthHeaderAsBearerToken(),
        readSessionCookie,
      ]),
      ignoreExpiration: false,
      secretOrKey: getJwtSecret(configService),
      algorithms: [JWT_ALGORITHM],
    });
  }

  async validate(payload: JwtPayload): Promise<AuthUser> {
    if (!payload?.sub) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    const [user, isRevoked] = await Promise.all([
      this.users.findOne({ where: { id: payload.sub } }),
      payload.jti ? this.revocation.isRevoked(payload.jti) : false,
    ]);
    const isEnded =
      isRevoked ||
      (user?.sessionsValidFrom &&
        payload.iat * 1000 < user.sessionsValidFrom.getTime());
    if (!user || user.status !== UserStatus.ACTIVE || isEnded) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      status: user.status,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };
  }
}
