import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreatePerformanceRuns1764067582000 implements MigrationInterface {
  name = 'CreatePerformanceRuns1764067582000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Existing environments each get a token of their own.
    await queryRunner.query(
      `ALTER TABLE "environments" ADD "verification_token" character varying(32) NOT NULL DEFAULT replace(gen_random_uuid()::text, '-', '')`,
    );

    await queryRunner.query(
      `CREATE TYPE "performance_type_enum" AS ENUM ('LOAD', 'STRESS', 'SPIKE', 'SOAK', 'CAPACITY')`,
    );
    await queryRunner.query(
      `CREATE TYPE "performance_run_status_enum" AS ENUM ('QUEUED', 'RUNNING', 'PASSED', 'FAILED', 'CANCELLED', 'ERROR')`,
    );
    await queryRunner.query(`
      CREATE TABLE "performance_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "connection_id" uuid NOT NULL,
        "environment_id" uuid,
        "base_url" character varying(2048) NOT NULL,
        "type" "performance_type_enum" NOT NULL,
        "status" "performance_run_status_enum" NOT NULL DEFAULT 'QUEUED',
        "config_json" jsonb NOT NULL,
        "results_json" jsonb,
        "ai_analysis_json" jsonb,
        "error_summary" character varying(500),
        "started_at" TIMESTAMPTZ,
        "completed_at" TIMESTAMPTZ,
        "created_by_id" uuid,
        CONSTRAINT "PK_performance_runs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_performance_runs_connection_project" FOREIGN KEY ("connection_id", "project_id") REFERENCES "application_connections"("id", "project_id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_performance_runs_environment" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_performance_runs_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_performance_runs_active_environment" ON "performance_runs" ("environment_id") WHERE "status" IN ('QUEUED', 'RUNNING')`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_performance_runs_project_id_created_at" ON "performance_runs" ("project_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_performance_runs_connection_id" ON "performance_runs" ("connection_id")`,
    );

    await queryRunner.query(
      `ALTER TYPE "evidence_kind_enum" ADD VALUE 'METRICS'`,
    );
    await queryRunner.query(`
      ALTER TABLE "evidence_artifacts"
        ALTER COLUMN "test_result_id" DROP NOT NULL,
        ADD "performance_run_id" uuid,
        ADD CONSTRAINT "FK_evidence_artifacts_performance_run" FOREIGN KEY ("performance_run_id") REFERENCES "performance_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        ADD CONSTRAINT "CHK_evidence_artifacts_owner" CHECK (num_nonnulls("test_result_id", "performance_run_id") = 1)
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_evidence_artifacts_performance_run_id" ON "evidence_artifacts" ("performance_run_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DELETE FROM "evidence_artifacts" WHERE "performance_run_id" IS NOT NULL`,
    );
    await queryRunner.query(`
      ALTER TABLE "evidence_artifacts"
        DROP CONSTRAINT "CHK_evidence_artifacts_owner",
        DROP COLUMN "performance_run_id",
        ALTER COLUMN "test_result_id" SET NOT NULL
    `);
    // PostgreSQL cannot remove a value, so the type is made again without it.
    await queryRunner.query(
      `ALTER TYPE "evidence_kind_enum" RENAME TO "evidence_kind_enum_old"`,
    );
    await queryRunner.query(
      `CREATE TYPE "evidence_kind_enum" AS ENUM ('SCREENSHOT', 'TRACE', 'LOG')`,
    );
    await queryRunner.query(
      `ALTER TABLE "evidence_artifacts" ALTER COLUMN "kind" TYPE "evidence_kind_enum" USING "kind"::text::"evidence_kind_enum"`,
    );
    await queryRunner.query(`DROP TYPE "evidence_kind_enum_old"`);
    await queryRunner.query(`DROP TABLE "performance_runs"`);
    await queryRunner.query(`DROP TYPE "performance_run_status_enum"`);
    await queryRunner.query(`DROP TYPE "performance_type_enum"`);
    await queryRunner.query(
      `ALTER TABLE "environments" DROP COLUMN "verification_token"`,
    );
  }
}
