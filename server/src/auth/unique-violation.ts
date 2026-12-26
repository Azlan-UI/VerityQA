import { QueryFailedError } from 'typeorm';

/** Two requests at once wanted the same address or Google account. */
export const isUniqueViolation = (error: unknown) =>
  error instanceof QueryFailedError &&
  (error.driverError as { code?: string }).code === '23505';
