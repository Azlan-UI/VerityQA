import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddProjectArchivedByAdmin1764067583000 implements MigrationInterface {
  name = 'AddProjectArchivedByAdmin1764067583000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "projects"
        ADD "archived_by_admin" boolean NOT NULL DEFAULT false,
        ADD CONSTRAINT "CHK_projects_archived_by_admin" CHECK (NOT "archived_by_admin" OR "status" = 'ARCHIVED')
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "projects" DROP COLUMN "archived_by_admin"`,
    );
  }
}
