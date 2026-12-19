import { Module } from '@nestjs/common';
import { CredentialsCipher } from './credentials-cipher';

/** Apart from ConnectionsModule, so the worker can read test accounts. */
@Module({ providers: [CredentialsCipher], exports: [CredentialsCipher] })
export class CredentialsModule {}
