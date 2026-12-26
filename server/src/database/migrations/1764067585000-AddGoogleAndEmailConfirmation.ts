import { MigrationInterface, QueryRunner } from 'typeorm';

/** Accounts of people who sign in with Google, and sign-ups that wait for their code. */
export class AddGoogleAndEmailConfirmation1764067585000 implements MigrationInterface {
  name = 'AddGoogleAndEmailConfirmation1764067585000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "users"
        ALTER COLUMN "password_hash" DROP NOT NULL,
        ADD COLUMN "google_id" varchar(255),
        ADD COLUMN "email_verified_at" timestamptz,
        ADD COLUMN "sessions_valid_from" timestamptz,
        ADD CONSTRAINT "UQ_users_google_id" UNIQUE ("google_id"),
        ADD CONSTRAINT "CHK_users_can_sign_in" CHECK ("password_hash" IS NOT NULL OR "google_id" IS NOT NULL)
    `);
    await queryRunner.query(`
      CREATE TABLE "pending_registrations" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        "name" varchar(120) NOT NULL,
        "email" varchar(255) NOT NULL,
        "password_hash" varchar(255) NOT NULL,
        "code_hash" varchar(64),
        "attempts" integer NOT NULL DEFAULT 0,
        "expires_at" timestamptz NOT NULL,
        CONSTRAINT "PK_pending_registrations_id" PRIMARY KEY ("id")
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_pending_registrations_email" ON "pending_registrations" ("email")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_pending_registrations_expires_at" ON "pending_registrations" ("expires_at")`,
    );
  }

  /** Accounts without a password stay, but nobody can sign in to them. */
  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "pending_registrations"`);
    await queryRunner.query(`
      ALTER TABLE "users"
        DROP CONSTRAINT "CHK_users_can_sign_in",
        DROP CONSTRAINT "UQ_users_google_id",
        DROP COLUMN "sessions_valid_from",
        DROP COLUMN "email_verified_at",
        DROP COLUMN "google_id"
    `);
    await queryRunner.query(
      `UPDATE "users" SET "password_hash" = '!' WHERE "password_hash" IS NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "users" ALTER COLUMN "password_hash" SET NOT NULL`,
    );
  }
}
