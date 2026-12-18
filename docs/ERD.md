# VerityQA — Core ERD (Phase 1/2/3 Slice)

**Status:** Core entities implemented for auth, projects, and centralized audit logging: `User`, `Project`, `AuditLog`. This document covers the current persisted schema slice; future modules will extend it.

## Entities

### User (`users`)

Represents a platform account. Authentication/project services are not implemented in this task; this entity is the persistence model for future modules.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | Primary key. PostgreSQL UUID generated via `pgcrypto`. |
| `name` | `varchar(120)` | No | - | Display name. |
| `email` | `varchar(255)` | No | - | Unique; normalized by application/seed before insert. Indexed (`UQ_users_email`, `IDX_users_email`). |
| `password_hash` | `varchar(255)` | No | - | Password hash only; never plain password. `select: false` in TypeORM entity. |
| `role` | `user_role_enum` | No | - | `ADMIN` or `DEVELOPER`. Matches backend role convention. |
| `status` | `user_status_enum` | No | `ACTIVE` | `ACTIVE` or `DISABLED`. |
| `created_at` | `timestamptz` | No | `now()` | UTC timestamp. |
| `updated_at` | `timestamptz` | No | `now()` | UTC timestamp, maintained by TypeORM. |

**Indexes/constraints**
- `PK_users_id` primary key on `id`.
- `UQ_users_email` unique constraint/index on `email`.
- `IDX_users_email` index on `email` (explicit lookup index).
- `IDX_users_role` index on `role`.
- `IDX_users_status` index on `status`.

**Rules**
- No public admin registration path is created by this task.
- Passwords are stored only as hashes.
- Roles/statuses are DB enums to keep values consistent with backend.

### Project (`projects`)

Represents a developer-owned testing workspace/project. Project services/controllers are not implemented in this task.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | Primary key. |
| `name` | `varchar(160)` | No | - | Project name; indexed for common lookup. |
| `description` | `text` | Yes | `NULL` | Optional project description. |
| `status` | `project_status_enum` | No | `ACTIVE` | `ACTIVE` or `ARCHIVED`. |
| `owner_id` | `uuid` | No | - | FK to `users.id`. Indexed. |
| `created_at` | `timestamptz` | No | `now()` | UTC timestamp. |
| `updated_at` | `timestamptz` | No | `now()` | UTC timestamp. |

**Indexes/constraints**
- `PK_projects_id` primary key on `id`.
- `FK_projects_owner_id_users_id` foreign key `owner_id -> users.id`.
- `IDX_projects_owner_id` index on `owner_id`.
- `IDX_projects_name` index on `name`.
- `IDX_projects_status` index on `status`.

## Relationships

### User 1 — * Project

- **Type:** One-to-many / many-to-one.
- **Owner side:** `Project.owner` is `@ManyToOne(() => User, user => user.projects, { nullable: false, onDelete: 'CASCADE' })`.
- **Inverse side:** `User.projects` is `@OneToMany(() => Project, project => project.owner)`.
- **Foreign key:** `projects.owner_id` references `users.id`.
- **Delete behavior:** `ON DELETE CASCADE`, `ON UPDATE NO ACTION`. Deleting a User deletes owned Projects. This is appropriate for the current ownership model; future modules should enforce authorization/soft-delete policy before exposing destructive operations.
- **Integrity:** `owner_id` is non-nullable; every Project belongs to exactly one User.

### AuditLog (`audit_logs`)

Immutable-style record of successful important changes. No secrets are stored.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | Primary key. |
| `actor_id` | `uuid` | No | - | FK to `users.id`; authenticated actor who performed the action. |
| `project_id` | `uuid` | Yes | `NULL` | FK to `projects.id`; nullable for non-project/global actions. |
| `action` | `audit_action_enum` | No | - | `CREATE`, `UPDATE`, `DELETE`. |
| `entity_type` | `varchar(64)` | No | - | Affected entity type, e.g. `Project`. |
| `entity_id` | `uuid` | No | - | Affected record ID. |
| `safe_metadata` | `jsonb` | Yes | `NULL` | Optional safe metadata. Sensitive keys (password/token/secret/authorization/cookie/api key/credential) are stripped by `AuditService`. |
| `created_at` | `timestamptz` | No | `now()` | UTC timestamp. |
| `updated_at` | `timestamptz` | No | `now()` | Base entity timestamp; audit rows are treated as immutable records by application convention. |

**Indexes/constraints**
- `PK_audit_logs_id` primary key on `id`.
- `FK_audit_logs_actor_id_users_id` foreign key `actor_id -> users.id` with `ON DELETE RESTRICT`.
- `FK_audit_logs_project_id_projects_id` foreign key `project_id -> projects.id` with `ON DELETE SET NULL`.
- `IDX_audit_logs_actor_id`, `IDX_audit_logs_project_id`, `IDX_audit_logs_entity_type`, `IDX_audit_logs_entity_id`, `IDX_audit_logs_created_at`.

**Rules**
- Created only for successful authorized changes in the relevant workflow transaction.
- Unauthorized/rejected/failed requests must not create success audit entries.
- Never stores passwords, password hashes, JWTs, refresh tokens, API keys, Authorization headers, cookies, or other sensitive credentials.

## Relationships

### User 1 — * AuditLog (actor)

- `AuditLog.actor` many-to-one `User`, non-nullable, `ON DELETE RESTRICT`.

### Project 1 — * AuditLog (optional)

- `AuditLog.project` many-to-one `Project`, nullable, `ON DELETE SET NULL` to preserve audit history if a project is physically removed in a future policy.

## Migrations

- `1764067572000-InitialDatabaseFoundation.ts` - baseline DB foundation (`pgcrypto` extension).
- `1764067573000-CreateUserAndProject.ts` - creates enums, `users`, `projects`, indexes, and FK.
- `1764067574000-CreateAuditLogs.ts` - creates `audit_action_enum`, `audit_logs`, indexes, and FKs.

`synchronize` remains `false`; schema changes are applied through TypeORM migrations.

## Controlled Admin Seed

- Script: `server/src/database/seeds/seed-admin.ts` (`npm run seed:admin`).
- Requires `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD` env vars; skips if not set.
- Optional: `ADMIN_SEED_NAME`, `ADMIN_SEED_BCRYPT_ROUNDS`.
- Creates an `ADMIN`/`ACTIVE` user only if email does not exist.
- Password is hashed with `bcrypt` before storage. No reusable admin password is hardcoded in the repository.
- This is a controlled bootstrap mechanism, not a public registration endpoint.
