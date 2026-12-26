import { ConfigService } from '@nestjs/config';

const TEST_ONLY_SECRET = 'verityqa-test-only-jwt-secret-not-for-real-use';
const MIN_LENGTH = 32;

/** The only one that is accepted, whatever a token says about itself. */
export const JWT_ALGORITHM = 'HS256';

/**
 * Returns the JWT signing secret. Outside NODE_ENV=test the app refuses to
 * start without a JWT_SECRET of at least 32 characters; there is no
 * built-in fallback secret that could be used to forge tokens.
 */
export function getJwtSecret(config: ConfigService): string {
  const secret = config.get<string>('JWT_SECRET')?.trim();
  if (secret && secret.length >= MIN_LENGTH) return secret;
  if (!secret && config.get<string>('NODE_ENV') === 'test') {
    return TEST_ONLY_SECRET;
  }
  throw new Error(
    `JWT_SECRET must be set to at least ${MIN_LENGTH} characters (see .env.example).`,
  );
}
