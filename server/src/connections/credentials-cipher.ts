import {
  Injectable,
  OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export interface TestCredentials {
  username: string;
  password: string;
}

const VERSION = 'v1';

/**
 * AES-256-GCM encryption for stored test accounts. The environment ID is
 * authenticated with the ciphertext, so a value copied to another
 * environment's row does not decrypt.
 */
@Injectable()
export class CredentialsCipher implements OnModuleInit {
  constructor(private readonly config: ConfigService) {}

  /** A malformed key should stop startup, not surface on first use. */
  onModuleInit(): void {
    this.readKey();
  }

  encrypt(credentials: TestCredentials, environmentId: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.requireKey(), iv);
    cipher.setAAD(Buffer.from(environmentId));
    const data = Buffer.concat([
      cipher.update(JSON.stringify(credentials), 'utf8'),
      cipher.final(),
    ]);
    return [
      VERSION,
      ...[iv, cipher.getAuthTag(), data].map((part) => part.toString('base64')),
    ].join('.');
  }

  decrypt(value: string, environmentId: string): TestCredentials {
    const [version, iv, tag, data] = value.split('.');
    if (version !== VERSION || !iv || !tag || !data) {
      throw new Error('Unsupported credential format');
    }
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.requireKey(),
      Buffer.from(iv, 'base64'),
      { authTagLength: 16 },
    );
    decipher.setAAD(Buffer.from(environmentId));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    const plain = Buffer.concat([
      decipher.update(Buffer.from(data, 'base64')),
      decipher.final(),
    ]);
    return JSON.parse(plain.toString('utf8')) as TestCredentials;
  }

  private requireKey(): Buffer {
    const key = this.readKey();
    if (!key) {
      throw new ServiceUnavailableException(
        'Storing test accounts is not configured on this server',
      );
    }
    return key;
  }

  private readKey(): Buffer | null {
    const value = this.config.get<string>('CREDENTIALS_ENCRYPTION_KEY')?.trim();
    if (!value) return null;
    const key = Buffer.from(value, 'base64');
    if (key.length !== 32) {
      throw new Error(
        'CREDENTIALS_ENCRYPTION_KEY must be 32 random bytes in base64 (see .env.example).',
      );
    }
    return key;
  }
}
