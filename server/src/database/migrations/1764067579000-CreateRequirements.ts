import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateRequirements1764067579000 implements MigrationInterface {
  name = 'CreateRequirements1764067579000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "test_type_enum" AS ENUM ('FUNCTIONAL', 'API', 'NEGATIVE', 'EDGE_CASE', 'INTEGRATION', 'REGRESSION', 'BROWSER_UI', 'ACCESSIBILITY', 'LOAD', 'STRESS', 'SPIKE', 'SOAK', 'CAPACITY')`,
    );
    await queryRunner.query(
      `CREATE TYPE "requirement_source_enum" AS ENUM ('DEVELOPER')`,
    );
    await queryRunner.query(
      `CREATE TYPE "requirement_status_enum" AS ENUM ('DRAFT', 'APPROVED', 'ARCHIVED')`,
    );
    await queryRunner.query(`
      CREATE TABLE "requirements" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
        "project_id" uuid NOT NULL,
        "description" text NOT NULL,
        "modules" text array NOT NULL DEFAULT '{}',
        "declined_modules" text array NOT NULL DEFAULT '{}',
        "test_types" "test_type_enum" array NOT NULL,
        "source" "requirement_source_enum" NOT NULL DEFAULT 'DEVELOPER',
        "status" "requirement_status_enum" NOT NULL DEFAULT 'DRAFT',
        "created_by_id" uuid,
        "approved_at" TIMESTAMPTZ,
        "approved_by_id" uuid,
        CONSTRAINT "PK_requirements_id" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_requirements_test_types" CHECK (cardinality("test_types") > 0),
        CONSTRAINT "CHK_requirements_approved_scope" CHECK ("status" <> 'APPROVED' OR ("approved_at" IS NOT NULL AND cardinality("modules") > 0)),
        CONSTRAINT "FK_requirements_project" FOREIGN KEY ("project_id") REFERENCES "projects"("id") ON DELETE CASCADE ON UPDATE NO ACTION,
        CONSTRAINT "FK_requirements_created_by" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION,
        CONSTRAINT "FK_requirements_approved_by" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_requirements_project_id_status" ON "requirements" ("project_id", "status")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "requirements"`);
    await queryRunner.query(`DROP TYPE "requirement_status_enum"`);
    await queryRunner.query(`DROP TYPE "requirement_source_enum"`);
    await queryRunner.query(`DROP TYPE "test_type_enum"`);
  }
}
