import { ConsoleLogger } from '@nestjs/common';

/** JSON lines for log tools in production, readable lines otherwise. */
export const usesJsonLog = () =>
  process.env.LOG_FORMAT
    ? process.env.LOG_FORMAT === 'json'
    : process.env.NODE_ENV === 'production';

export const createLogger = () => new ConsoleLogger({ json: usesJsonLog() });
