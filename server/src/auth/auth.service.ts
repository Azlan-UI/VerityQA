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
import {
  AuthResponse,
  AuthUser,
  AuthMessageResponse,
  PendingRegistrationResponse,
  SignInOptions,
} from './auth.types';
import { GoogleSignInDto } from './dto/google-sign-in.dto';
import { ConfirmRegistrationDto } from './dto/confirm-registration.dto';
import {
  GoogleIdentity,
  GoogleIdentityService,
} from './google-identity.service';
import { RegistrationService } from './registration.service';
import { isUniqueViolation } from './unique-violation';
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
    private readonly registration: RegistrationService,
    private readonly google: GoogleIdentityService,
  ) {}

  options(): SignInOptions {
    return { googleClientId: this.google.clientId };
  }

  private startSession(user: User): AuthResponse {
    return {
      accessToken: this.signToken(user),
      tokenType: 'Bearer',
      expiresIn: this.getExpiresIn(),
      user: this.toAuthUser(user),
    };
  }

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

  /** With mail set up, the account is only created by the code sent there. */
  async register(
    dto: RegisterDto,
  ): Promise<AuthResponse | PendingRegistrationResponse> {
    const email = dto.email.trim().toLowerCase();
    if (this.registration.isNeeded) {
      const registrationId = await this.registration.start({
        name: dto.name.trim(),
        email,
        passwordHash: await bcrypt.hash(dto.password, BCRYPT_ROUNDS),
      });
      return { registrationId, message: 'We sent a message to this address' };
    }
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
    return this.startSession(await this.users.save(user));
  }

  async confirmRegistration(
    dto: ConfirmRegistrationDto,
  ): Promise<AuthResponse> {
    return this.startSession(
      await this.registration.confirm(dto.registrationId, dto.code),
    );
  }

  async signInWithGoogle(dto: GoogleSignInDto): Promise<AuthResponse> {
    const person = await this.google.verify(dto.credential, dto.nonce);
    try {
      const user = await this.findOrCreate(person);
      if (user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException('This account is disabled');
      }
      return this.startSession(user);
    } catch (error) {
      if (!isUniqueViolation(error)) throw error;
      throw new ConflictException('Try again');
    }
  }

  private async findOrCreate(person: GoogleIdentity): Promise<User> {
    const known = await this.users.findOneBy({ googleId: person.id });
    if (known) return known;

    const sameEmail = await this.users
      .createQueryBuilder('user')
      .addSelect('user.googleId')
      .where('user.email = :email', { email: person.email })
      .getOne();
    if (!sameEmail) {
      return this.users.save(
        this.users.create({
          name: person.name,
          email: person.email,
          passwordHash: null,
          googleId: person.id,
          emailVerifiedAt: new Date(),
          role: UserRole.DEVELOPER,
          status: UserStatus.ACTIVE,
        }),
      );
    }
    if (sameEmail.status !== UserStatus.ACTIVE) return sameEmail;
    if (sameEmail.googleId || !person.ownsMailbox) {
      throw new ConflictException(
        'This address already has an account. Sign in with your password',
      );
    }
    // Anybody could have signed up with an address that was never confirmed.
    // Whoever did so loses the password and every session.
    const isConfirmed = sameEmail.emailVerifiedAt !== null;
    await this.users.update(sameEmail.id, {
      googleId: person.id,
      ...(isConfirmed
        ? {}
        : {
            passwordHash: null,
            emailVerifiedAt: new Date(),
            sessionsValidFrom: new Date(Math.floor(Date.now() / 1000) * 1000),
          }),
    });
    return this.users.findOneByOrFail({ id: sameEmail.id });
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
    if (!user?.passwordHash || !valid || user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException('Invalid email or password');
    }

    return this.startSession(user);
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
