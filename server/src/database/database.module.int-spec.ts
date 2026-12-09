import { Test } from '@nestjs/testing';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database.module';
import { DataSource } from 'typeorm';

describe('DatabaseModule integration (requires PostgreSQL)', () => {
  const hasDb =
    !!(process.env.DB_PASSWORD || process.env.POSTGRES_PASSWORD) &&
    !!(process.env.DB_HOST || process.env.POSTGRES_HOST || process.env.DB_NAME);

  (hasDb ? it : it.skip)(
    'connects and reports initialized datasource',
    async () => {
      const mod = await Test.createTestingModule({
        imports: [
          ConfigModule.forRoot({
            isGlobal: true,
            envFilePath: ['.env', '../.env'],
          }),
          DatabaseModule,
        ],
      }).compile();

      const app = mod.createNestApplication();
      await app.init();
      const ds = app.get(DataSource);
      expect(ds.isInitialized).toBe(true);
      await app.close();
    },
  );
});
