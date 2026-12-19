import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateConnectionsAndEnvironments1764067576000 implements MigrationInterface {
  name = 'CreateConnectionsAndEnvironments1764067576000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "connection_kind_enum" AS ENUM ('WEBSITE', 'API', 'BOTH')`,
    );
    await queryRunner.query(
      `CREATE TYPE "connection_status_enum" AS ENUM ('ACTIVE', 'ARCHIVED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "environment_type_enum" AS ENUM ('DEVELOPMENT', 'STAGING', 'TESTING', 'PRODUCTION')`,
    );
    await queryRunner.query(
      `CREATE TYPE "environment_status_enum" AS ENUM ('ENABLED', 'DISABLED')`,
    );
    await queryRunner.query(
      `CREATE TYPE "verification_status_enum" AS ENUM ('UNVERIFIED', 'VERIFIED', 'FAILED')`,
    );

    await queryRunner.query(`
      CREATE TABLE "application_connections" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "name" character varying(120) NOT NULL,
        "kind" "connection_kind_enum" NOT NULL,
        "allowed_hosts" text[] NOT NULL,
        "status" "connection_status_enum" NOT NULL DEFAULT 'ACTIVE',
        "authorization_confirmed_at" TIMESTAMPTZ NOT NULL,
        CONSTRAINT "PK_application_connections_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_application_connections_id_project_id" UNIQUE ("id", "project_id"),
        CONSTRAINT "CHK_application_connections_allowed_hosts" CHECK (cardinality("allowed_hosts") > 0),
        CONSTRAINT "FK_application_connections_project_id_projects_id" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    // Also serves lookups by project_id.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_application_connections_project_id_name" ON "application_connections" ("project_id", lower("name"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_application_connections_status" ON "application_connections" ("status")`,
    );

    await queryRunner.query(`
      CREATE TABLE "environments" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "connection_id" uuid NOT NULL,
        "name" character varying(80) NOT NULL,
        "type" "environment_type_enum" NOT NULL,
        "base_url" character varying(2048) NOT NULL,
        "config_json" jsonb NOT NULL DEFAULT '{}'::jsonb,
        "status" "environment_status_enum" NOT NULL,
        "verification_status" "verification_status_enum" NOT NULL DEFAULT 'UNVERIFIED',
        "verified_at" TIMESTAMPTZ,
        "credentials_encrypted" text,
        CONSTRAINT "PK_environments_id" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_environments_connection_id_base_url" UNIQUE ("connection_id", "base_url"),
        CONSTRAINT "FK_environments_connection_project" FOREIGN KEY ("connection_id", "project_id") REFERENCES "application_connections"("id", "project_id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_environments_project_id" ON "environments" ("project_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_environments_status" ON "environments" ("status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "environments"`);
    await queryRunner.query(`DROP TABLE "application_connections"`);
    await queryRunner.query(`DROP TYPE "verification_status_enum"`);
    await queryRunner.query(`DROP TYPE "environment_status_enum"`);
    await queryRunner.query(`DROP TYPE "environment_type_enum"`);
    await queryRunner.query(`DROP TYPE "connection_status_enum"`);
    await queryRunner.query(`DROP TYPE "connection_kind_enum"`);
  }
}
