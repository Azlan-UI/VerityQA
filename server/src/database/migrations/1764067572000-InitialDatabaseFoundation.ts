import { MigrationInterface, QueryRunner } from 'typeorm';

export class InitialDatabaseFoundation1764067572000 implements MigrationInterface {
  name = 'InitialDatabaseFoundation1764067572000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS "pgcrypto"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP EXTENSION IF EXISTS "pgcrypto"`);
  }
}
