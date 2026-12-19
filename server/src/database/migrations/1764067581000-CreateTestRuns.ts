import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTestRuns1764067581000 implements MigrationInterface {
  name = 'CreateTestRuns1764067581000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "test_run_status_enum" AS ENUM ('QUEUED', 'PREPARING', 'RUNNING', 'PASSED', 'FAILED', 'PARTIAL', 'CANCELLED', 'ERROR')`,
    );
    await queryRunner.query(
      `CREATE TYPE "test_result_status_enum" AS ENUM ('PASSED', 'FAILED', 'BLOCKED', 'SKIPPED', 'INCONCLUSIVE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "evidence_kind_enum" AS ENUM ('SCREENSHOT', 'TRACE', 'LOG')`,
    );

    await queryRunner.query(`
      CREATE TABLE "test_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "connection_id" uuid NOT NULL,
        "environment_id" uuid,
        "base_url" character varying(2048) NOT NULL,
        "status" "test_run_status_enum" NOT NULL DEFAULT 'QUEUED',
        "scope_json" jsonb NOT NULL,
        "config_json" jsonb NOT NULL,
        "total_tests" integer NOT NULL,
        "summary_json" jsonb,
        "error_summary" character varying(500),
        "started_at" TIMESTAMPTZ,
        "completed_at" TIMESTAMPTZ,
        "created_by_id" uuid,
        CONSTRAINT "PK_test_runs_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_test_runs_total_tests" CHECK ("total_tests" > 0),
        CONSTRAINT "FK_test_runs_connection_project" FOREIGN KEY ("connection_id", "project_id") REFERENCES "application_connections"("id", "project_id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_runs_environment" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_runs_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_test_runs_active_environment" ON "test_runs" ("environment_id") WHERE "status" IN ('QUEUED', 'PREPARING', 'RUNNING')`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_test_runs_project_id_created_at" ON "test_runs" ("project_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_test_runs_connection_id" ON "test_runs" ("connection_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "test_results" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "test_run_id" uuid NOT NULL,
        "test_case_id" uuid,
        "position" smallint NOT NULL,
        "snapshot_json" jsonb NOT NULL,
        "status" "test_result_status_enum",
        "attempts" smallint NOT NULL DEFAULT 0,
        "started_at" TIMESTAMPTZ,
        "duration_ms" integer,
        "error_summary" character varying(1000),
        "metrics_json" jsonb,
        "ai_analysis_json" jsonb,
        CONSTRAINT "PK_test_results_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_test_results_run_position" UNIQUE ("test_run_id", "position"),
        CONSTRAINT "FK_test_results_run" FOREIGN KEY ("test_run_id") REFERENCES "test_runs"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_results_case" FOREIGN KEY ("test_case_id") REFERENCES "test_cases"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_test_results_test_case_id" ON "test_results" ("test_case_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "evidence_artifacts" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "test_result_id" uuid NOT NULL,
        "kind" "evidence_kind_enum" NOT NULL,
        "storage_path" character varying(255) NOT NULL,
        "content_type" character varying(100) NOT NULL,
        "size_bytes" integer NOT NULL,
        "sha256" character(64) NOT NULL,
        CONSTRAINT "PK_evidence_artifacts_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_evidence_artifacts_storage_path" UNIQUE ("storage_path"),
        CONSTRAINT "FK_evidence_artifacts_result" FOREIGN KEY ("test_result_id") REFERENCES "test_results"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_evidence_artifacts_test_result_id" ON "evidence_artifacts" ("test_result_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_evidence_artifacts_created_at" ON "evidence_artifacts" ("created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "evidence_artifacts"`);
    await queryRunner.query(`DROP TABLE "test_results"`);
    await queryRunner.query(`DROP TABLE "test_runs"`);
    await queryRunner.query(`DROP TYPE "evidence_kind_enum"`);
    await queryRunner.query(`DROP TYPE "test_result_status_enum"`);
    await queryRunner.query(`DROP TYPE "test_run_status_enum"`);
  }
}
