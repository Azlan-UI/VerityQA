import { Module } from '@nestjs/common';
import { JwtModule, type JwtSignOptions } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { JwtStrategy } from './strategies/jwt.strategy';
import { User } from '../database/entities/user.entity';
import { getJwtSecret, JWT_ALGORITHM } from './jwt-secret';
import { SessionRevocation } from './session-revocation.service';
import { createRemoteJWKSet } from 'jose';
import { MailModule } from '../mail/mail.module';
import { PendingRegistration } from '../database/entities/pending-registration.entity';
import { GOOGLE_KEYS, GoogleIdentityService } from './google-identity.service';
import { RegistrationService } from './registration.service';

const GOOGLE_KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs';

@Module({
  imports: [
    ConfigModule,
    MailModule,
    PassportModule.register({ defaultStrategy: 'jwt' }),
    TypeOrmModule.forFeature([User, PendingRegistration]),
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: getJwtSecret(config),
        signOptions: {
          algorithm: JWT_ALGORITHM,
          expiresIn: (config.get<string>('JWT_EXPIRES_IN') ??
            '1h') as JwtSignOptions['expiresIn'],
        },
        verifyOptions: { algorithms: [JWT_ALGORITHM] },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    SessionRevocation,
    RegistrationService,
    GoogleIdentityService,
    {
      provide: GOOGLE_KEYS,
      useFactory: () => createRemoteJWKSet(new URL(GOOGLE_KEYS_URL)),
    },
  ],
  exports: [AuthService, JwtModule, PassportModule],
})
export class AuthModule {}
