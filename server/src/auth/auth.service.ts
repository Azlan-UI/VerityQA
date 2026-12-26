import {
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'node:crypto';
import { User } from '../database/entities/user.entity';
import { UserRole } from '../database/entities/user-role.enum';
import { UserStatus } from '../database/entities/user-status.enum';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { AuthResponse, AuthUser, AuthMessageResponse } from './auth.types';
import { ConfigService } from '@nestjs/config';
import { SessionRevocation } from './session-revocation.service';
import type { JwtPayload } from './strategies/jwt.strategy';

const BCRYPT_ROUNDS = 12;

@Injectable()
export class AuthService {
  /** Compared when an email has no account, so that the answer takes as long. */
  private readonly unknownUserHash = bcrypt.hash(randomUUID(), BCRYPT_ROUNDS);

  constructor(
    @InjectRepository(User) private readonly users: Repository<User>,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly revocation: SessionRevocation,
  ) {}

  private toAuthUser(user: User): AuthUser {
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

  private signToken(user: User): string {
    return this.jwtService.sign(
      { sub: user.id, email: user.email, role: user.role },
      { jwtid: randomUUID() },
    );
  }

  private getExpiresIn(): string {
    return this.configService.get<string>('JWT_EXPIRES_IN') ?? '1h';
  }

  async register(dto: RegisterDto): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const existing = await this.users.findOne({ where: { email } });
    if (existing) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(dto.password, BCRYPT_ROUNDS);
    const user = this.users.create({
      name: dto.name.trim(),
      email,
      passwordHash,
      role: UserRole.DEVELOPER, // never trust client role
      status: UserStatus.ACTIVE,
    });
    const saved = await this.users.save(user);
    return {
      accessToken: this.signToken(saved),
      tokenType: 'Bearer',
      expiresIn: this.getExpiresIn(),
      user: this.toAuthUser(saved),
    };
  }

  async login(dto: LoginDto): Promise<AuthResponse> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.users
      .createQueryBuilder('user')
      .addSelect('user.passwordHash')
      .where('user.email = :email', { email })
      .getOne();

    // Always compared: a faster answer would tell which emails have an account.
    const valid = await bcrypt.compare(
      dto.password,
      user?.passwordHash ?? (await this.unknownUserHash),
    );
    if (!user || !valid || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return {
      accessToken: this.signToken(user),
      tokenType: 'Bearer',
      expiresIn: this.getExpiresIn(),
      user: this.toAuthUser(user),
    };
  }

  /** Ends the session of this token, so a copy of it is worthless too. */
  async logout(token: string | null): Promise<AuthMessageResponse> {
    const payload = token ? this.readToken(token) : null;
    if (payload?.jti) await this.revocation.revoke(payload.jti, payload.exp);
    return { message: 'Logged out' };
  }

  /** Null for a token that is not valid any more, which needs no ending. */
  private readToken(token: string): JwtPayload | null {
    try {
      return this.jwtService.verify<JwtPayload>(token);
    } catch {
      return null;
    }
  }
}
