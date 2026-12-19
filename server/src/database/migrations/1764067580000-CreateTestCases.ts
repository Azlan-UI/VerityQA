import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTestCases1764067580000 implements MigrationInterface {
  name = 'CreateTestCases1764067580000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "planning_run_status_enum" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "test_case_status_enum" AS ENUM ('DRAFT', 'APPROVED', 'REJECTED', 'ARCHIVED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "test_case_priority_enum" AS ENUM ('HIGH', 'MEDIUM', 'LOW')`,
    );
    await queryRunner.query(
      `CREATE TYPE "test_case_author_enum" AS ENUM ('AI', 'TEMPLATE', 'DEVELOPER')`,
    );
    await queryRunner.query(`
      CREATE TABLE "planning_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "requirement_id" uuid NOT NULL,
        "status" "planning_run_status_enum" NOT NULL DEFAULT 'QUEUED',
        "config_json" jsonb NOT NULL,
        "summary_json" jsonb,
        "error_summary" character varying(500),
        "started_at" TIMESTAMPTZ,
        "completed_at" TIMESTAMPTZ,
        "created_by_id" uuid,
        CONSTRAINT "PK_planning_runs_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_planning_runs_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_planning_runs_requirement" FOREIGN KEY ("requirement_id") REFERENCES "requirements"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_planning_runs_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_planning_runs_active_requirement" ON "planning_runs" ("requirement_id") WHERE "status" IN ('QUEUED', 'RUNNING')`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_planning_runs_project_id_created_at" ON "planning_runs" ("project_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_planning_runs_requirement_id" ON "planning_runs" ("requirement_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "test_cases" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "requirement_id" uuid,
        "planning_run_id" uuid,
        "module" character varying(60) NOT NULL,
        "title" character varying(200) NOT NULL,
        "description" text,
        "type" "test_type_enum" NOT NULL,
        "priority" "test_case_priority_enum" NOT NULL DEFAULT 'MEDIUM',
        "preconditions_json" jsonb NOT NULL DEFAULT '[]',
        "input_data_json" jsonb NOT NULL DEFAULT '[]',
        "steps_json" jsonb NOT NULL DEFAULT '[]',
        "assertions_json" jsonb NOT NULL DEFAULT '[]',
        "expected_result" text,
        "assumptions_json" jsonb NOT NULL DEFAULT '[]',
        "target_page_id" uuid,
        "target_endpoint_id" uuid,
        "status" "test_case_status_enum" NOT NULL DEFAULT 'DRAFT',
        "generated_by" "test_case_author_enum" NOT NULL DEFAULT 'DEVELOPER',
        "rejection_reason" character varying(500),
        "reviewed_at" TIMESTAMPTZ,
        "reviewed_by_id" uuid,
        "created_by_id" uuid,
        CONSTRAINT "PK_test_cases_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_test_cases_approved" CHECK ("status" <> 'APPROVED' OR ("reviewed_at" IS NOT NULL AND jsonb_array_length("steps_json") > 0 AND jsonb_array_length("assertions_json") > 0)),
        CONSTRAINT "FK_test_cases_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_cases_requirement" FOREIGN KEY ("requirement_id") REFERENCES "requirements"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_cases_planning_run" FOREIGN KEY ("planning_run_id") REFERENCES "planning_runs"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_cases_target_page" FOREIGN KEY ("target_page_id") REFERENCES "discovered_pages"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_cases_target_endpoint" FOREIGN KEY ("target_endpoint_id") REFERENCES "api_endpoints"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_cases_reviewed_by" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_test_cases_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_test_cases_project_id_status" ON "test_cases" ("project_id", "status")`,
    );
    for (const column of [
      'requirement_id',
      'planning_run_id',
      'target_page_id',
      'target_endpoint_id',
    ]) {
      await queryRunner.query(
        `CREATE INDEX "IDX_test_cases_${column}" ON "test_cases" ("${column}")`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "test_cases"`);
    await queryRunner.query(`DROP TABLE "planning_runs"`);
    await queryRunner.query(`DROP TYPE "test_case_author_enum"`);
    await queryRunner.query(`DROP TYPE "test_case_priority_enum"`);
    await queryRunner.query(`DROP TYPE "test_case_status_enum"`);
    await queryRunner.query(`DROP TYPE "planning_run_status_enum"`);
  }
}
