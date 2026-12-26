import { browserOptions } from './browser-options';

describe('browserOptions', () => {
  it('keeps the secrets of the worker away from the browser', () => {
    const before = process.env;
    process.env = {
      PATH: '/bin',
      DB_PASSWORD: 'a',
      JWT_SECRET: 'b',
      CREDENTIALS_ENCRYPTION_KEY: 'c',
    };
    const { env } = browserOptions();
    process.env = before;
    expect(env).toEqual({ PATH: '/bin' });
  });
});
