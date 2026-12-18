import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * users.email already has the UQ_users_email unique constraint, whose
 * backing index serves every lookup by email. IDX_users_email duplicated it.
 */
export class DropRedundantUserEmailIndex1764067575000 implements MigrationInterface {
  name = 'DropRedundantUserEmailIndex1764067575000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "public"."IDX_users_email"`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE INDEX IF NOT EXISTS "IDX_users_email" ON "users" ("email")`,
    );
  }
}
