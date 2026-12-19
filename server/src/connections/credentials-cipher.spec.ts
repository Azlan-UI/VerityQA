import { ConfigService } from '@nestjs/config';
import { CredentialsCipher } from './credentials-cipher';

const cipherWith = (key?: string) =>
  new CredentialsCipher({ get: () => key } as unknown as ConfigService);
const key = Buffer.alloc(32, 7).toString('base64');
const account = { username: 'tester', password: 'S3cret-pässword' };

describe('CredentialsCipher', () => {
  it('round-trips without exposing plaintext or repeating ciphertext', () => {
    const cipher = cipherWith(key);
    const first = cipher.encrypt(account, 'env-1');
    expect(first).not.toContain(account.password);
    expect(cipher.encrypt(account, 'env-1')).not.toBe(first);
    expect(cipher.decrypt(first, 'env-1')).toEqual(account);
  });

  it('rejects another environment, another key and tampering', () => {
    const value = cipherWith(key).encrypt(account, 'env-1');
    expect(() => cipherWith(key).decrypt(value, 'env-2')).toThrow();
    const otherKey = Buffer.alloc(32, 8).toString('base64');
    expect(() => cipherWith(otherKey).decrypt(value, 'env-1')).toThrow();
    const parts = value.split('.');
    const data = Buffer.from(parts[3], 'base64');
    data[0] ^= 1;
    parts[3] = data.toString('base64');
    expect(() => cipherWith(key).decrypt(parts.join('.'), 'env-1')).toThrow();
  });

  it('starts without a key but refuses to store credentials', () => {
    const cipher = cipherWith(undefined);
    expect(() => cipher.onModuleInit()).not.toThrow();
    expect(() => cipher.encrypt(account, 'env-1')).toThrow(/not configured/);
  });

  it('refuses to start with a key of the wrong size', () => {
    expect(() => cipherWith('c2hvcnQ=').onModuleInit()).toThrow(/32 random/);
  });
});
