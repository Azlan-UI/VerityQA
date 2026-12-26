import { MigrationInterface, QueryRunner } from 'typeorm';

/** Lets an account be deleted while the record of what it did stays. */
export class KeepAuditLogsOfDeletedUsers1764067584000 implements MigrationInterface {
  name = 'KeepAuditLogsOfDeletedUsers1764067584000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
        ALTER COLUMN "actor_id" DROP NOT NULL,
        DROP CONSTRAINT "FK_audit_logs_actor_id_users_id",
        ADD CONSTRAINT "FK_audit_logs_actor_id_users_id" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL
    `);
  }

  /** The old schema has no place for records of deleted accounts. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "audit_logs" WHERE "actor_id" IS NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "audit_logs"
        ALTER COLUMN "actor_id" SET NOT NULL,
        DROP CONSTRAINT "FK_audit_logs_actor_id_users_id",
        ADD CONSTRAINT "FK_audit_logs_actor_id_users_id" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT
    `);
  }
}
