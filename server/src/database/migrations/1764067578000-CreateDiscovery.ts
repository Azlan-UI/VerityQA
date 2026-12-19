import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateDiscovery1764067578000 implements MigrationInterface {
  name = 'CreateDiscovery1764067578000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "discovery_run_status_enum" AS ENUM ('QUEUED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "discovered_page_status_enum" AS ENUM ('ACCESSIBLE', 'PROTECTED', 'REDIRECTED', 'INACCESSIBLE')`,
    );
    await queryRunner.query(`
      CREATE TABLE "discovery_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "connection_id" uuid NOT NULL,
        "environment_id" uuid,
        "base_url" character varying(2048) NOT NULL,
        "start_paths" text array NOT NULL DEFAULT '{}',
        "status" "discovery_run_status_enum" NOT NULL DEFAULT 'QUEUED',
        "limits_json" jsonb NOT NULL,
        "summary_json" jsonb,
        "error_summary" character varying(500),
        "started_at" TIMESTAMPTZ,
        "completed_at" TIMESTAMPTZ,
        "created_by_id" uuid,
        CONSTRAINT "PK_discovery_runs_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_discovery_runs_id_connection_project" UNIQUE ("id", "connection_id", "project_id"),
        CONSTRAINT "FK_discovery_runs_connection_project" FOREIGN KEY ("connection_id", "project_id") REFERENCES "application_connections"("id", "project_id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_discovery_runs_environment" FOREIGN KEY ("environment_id") REFERENCES "environments"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_discovery_runs_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_discovery_runs_active_environment" ON "discovery_runs" ("environment_id") WHERE "status" IN ('QUEUED', 'RUNNING')`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_discovery_runs_project_id_created_at" ON "discovery_runs" ("project_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_discovery_runs_connection_id" ON "discovery_runs" ("connection_id")`,
    );

    await queryRunner.query(`
      CREATE TABLE "discovered_pages" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "discovery_run_id" uuid NOT NULL,
        "project_id" uuid NOT NULL,
        "connection_id" uuid NOT NULL,
        "url" character varying(2048) NOT NULL,
        "path" character varying(1024) NOT NULL,
        "title" character varying(500),
        "status" "discovered_page_status_enum" NOT NULL,
        "http_status" smallint,
        "detail" character varying(2048),
        "depth" smallint NOT NULL,
        "page_type" character varying(60),
        "module_candidate" character varying(60),
        "elements_json" jsonb,
        CONSTRAINT "PK_discovered_pages_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_discovered_pages_run_url" UNIQUE ("discovery_run_id", "url"),
        CONSTRAINT "FK_discovered_pages_run_connection_project" FOREIGN KEY ("discovery_run_id", "connection_id", "project_id") REFERENCES "discovery_runs"("id", "connection_id", "project_id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_discovered_pages_project_id" ON "discovered_pages" ("project_id")`,
    );

    // The run that first observed an endpoint; null for imported endpoints.
    await queryRunner.query(
      `ALTER TABLE "api_endpoints" ADD "discovery_run_id" uuid, ADD CONSTRAINT "FK_api_endpoints_discovery_run" FOREIGN KEY ("discovery_run_id") REFERENCES "discovery_runs"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_api_endpoints_discovery_run_id" ON "api_endpoints" ("discovery_run_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "api_endpoints" DROP COLUMN "discovery_run_id"`,
    );
    await queryRunner.query(`DROP TABLE "discovered_pages"`);
    await queryRunner.query(`DROP TABLE "discovery_runs"`);
    await queryRunner.query(`DROP TYPE "discovered_page_status_enum"`);
    await queryRunner.query(`DROP TYPE "discovery_run_status_enum"`);
  }
}
