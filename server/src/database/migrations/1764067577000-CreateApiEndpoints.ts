import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateApiEndpoints1764067577000 implements MigrationInterface {
  name = 'CreateApiEndpoints1764067577000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "http_method_enum" AS ENUM ('GET', 'POST', 'PUT', 'PATCH', 'DELETE')`,
    );
    await queryRunner.query(
      `CREATE TYPE "api_endpoint_source_enum" AS ENUM ('POSTMAN', 'OPENAPI', 'OBSERVED')`,
    );
    await queryRunner.query(`
      CREATE TABLE "api_endpoints" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "connection_id" uuid NOT NULL,
        "method" "http_method_enum" NOT NULL,
        "path" character varying(1024) NOT NULL,
        "summary" character varying(500),
        "auth_type" character varying(120),
        "parameters_json" jsonb NOT NULL DEFAULT '[]',
        "request_schema_json" jsonb,
        "response_examples_json" jsonb NOT NULL DEFAULT '[]',
        "has_scripts" boolean NOT NULL DEFAULT false,
        "source" "api_endpoint_source_enum" NOT NULL,
        CONSTRAINT "PK_api_endpoints_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_api_endpoints_connection_project" FOREIGN KEY ("connection_id", "project_id") REFERENCES "application_connections"("id", "project_id") ON DELETE CASCADE ON UPDATE NO ACTION
      )
    `);
    // /users/{id} and /users/{userId} are the same endpoint.
    await queryRunner.query(
      `CREATE UNIQUE INDEX "UQ_api_endpoints_connection_method_path" ON "api_endpoints" ("connection_id", "method", (regexp_replace("path", '\\{[^{}]*\\}', '{}', 'g')))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_api_endpoints_project_id" ON "api_endpoints" ("project_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "api_endpoints"`);
    await queryRunner.query(`DROP TYPE "api_endpoint_source_enum"`);
    await queryRunner.query(`DROP TYPE "http_method_enum"`);
  }
}
