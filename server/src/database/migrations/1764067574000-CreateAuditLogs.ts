import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuditLogs1764067574000 implements MigrationInterface {
  name = 'CreateAuditLogs1764067574000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "audit_action_enum" AS ENUM ('CREATE', 'UPDATE', 'DELETE')`,
    );
    await queryRunner.query(`
      CREATE TABLE "audit_logs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "actor_id" uuid NOT NULL,
        "project_id" uuid,
        "action" "audit_action_enum" NOT NULL,
        "entity_type" character varying(64) NOT NULL,
        "entity_id" uuid NOT NULL,
        "safe_metadata" jsonb,
        CONSTRAINT "PK_audit_logs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_audit_logs_actor_id_users_id" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION,
        CONSTRAINT "FK_audit_logs_project_id_projects_id" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_logs_actor_id" ON "audit_logs" ("actor_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_logs_project_id" ON "audit_logs" ("project_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_logs_entity_type" ON "audit_logs" ("entity_type")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_logs_entity_id" ON "audit_logs" ("entity_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_audit_logs_created_at" ON "audit_logs" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_created_at"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_entity_id"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_entity_type"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_project_id"`);
    await queryRunner.query(`DROP INDEX "public"."IDX_audit_logs_actor_id"`);
    await queryRunner.query(`DROP TABLE "audit_logs"`);
    await queryRunner.query(`DROP TYPE "audit_action_enum"`);
  }
}
