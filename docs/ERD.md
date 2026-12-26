# VerityQA — Core ERD (Phases 1–10)

**Status:** Entities implemented for auth, projects, audit logging, connections, API imports, discovery, requirements, test cases, test runs and performance runs: `User`, `Project`, `AuditLog`, `ApplicationConnection`, `Environment`, `ApiEndpoint`, `DiscoveryRun`, `DiscoveredPage`, `Requirement`, `PlanningRun`, `TestCase`, `TestRun`, `TestResult`, `EvidenceArtifact`, `PerformanceRun`. This document covers the current persisted schema slice; future modules will extend it.

## Entities

### User (`users`)

Represents a platform account. Authentication/project services are not implemented in this task; this entity is the persistence model for future modules.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | Primary key. PostgreSQL UUID generated via `pgcrypto`. |
| `name` | `varchar(120)` | No | - | Display name. |
| `email` | `varchar(255)` | No | - | Unique; normalized by application/seed before insert. Indexed by `UQ_users_email`. |
| `password_hash` | `varchar(255)` | Yes | - | Password hash only; never plain password. `select: false` in TypeORM entity. `NULL` for somebody who only signs in with Google. |
| `google_id` | `varchar(255)` | Yes | - | Google's permanent number of the person (`sub`). Unique. `select: false`. |
| `email_verified_at` | `timestamptz` | Yes | - | When the address was confirmed by a code or by Google. `NULL` for accounts from before, and without a mail server. |
| `sessions_valid_from` | `timestamptz` | Yes | - | Sessions that began earlier have ended. |
| `role` | `user_role_enum` | No | - | `ADMIN` or `DEVELOPER`. Matches backend role convention. |
| `status` | `user_status_enum` | No | `ACTIVE` | `ACTIVE` or `DISABLED`. |
| `created_at` | `timestamptz` | No | `now()` | UTC timestamp. |
| `updated_at` | `timestamptz` | No | `now()` | UTC timestamp, maintained by TypeORM. |

**Indexes/constraints**
- `PK_users_id` primary key on `id`.
- `UQ_users_email` unique constraint/index on `email`.
- `UQ_users_google_id` unique constraint on `google_id`.
- `CHK_users_can_sign_in`: a password hash or a Google number is set.
- `IDX_users_role` index on `role`.
- `IDX_users_status` index on `status`.

**Rules**
- No public admin registration path is created by this task.
- Passwords are stored only as hashes.
- Roles/statuses are DB enums to keep values consistent with backend.

### PendingRegistration (`pending_registrations`)

A sign-up whose address is not confirmed yet. Rows are deleted after an hour, or once an account exists.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | Primary key; only the browser that signed up knows it. |
| `name`, `email`, `password_hash` | as in `users` | No | - | Become the account. `email` is indexed, not unique. |
| `code_hash` | `varchar(64)` | Yes | - | SHA-256 of the id and the code. `NULL` if the address already has an account. |
| `attempts` | `integer` | No | `0` | Codes tried, at most 5. |
| `expires_at` | `timestamptz` | No | - | 15 minutes after the sign-up. Indexed. |
| `created_at`, `updated_at` | `timestamptz` | No | `now()` | UTC timestamps. |

### Project (`projects`)

Represents a developer-owned testing workspace/project. Project services/controllers are not implemented in this task.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id` | `uuid` | No | `gen_random_uuid()` | Primary key. |
| `name` | `varchar(160)` | No | - | Project name; indexed for common lookup. |
| `description` | `text` | Yes | `NULL` | Optional project description. |
| `status` | `project_status_enum` | No | `ACTIVE` | `ACTIVE` or `ARCHIVED`. |
| `archived_by_admin` | `boolean` | No | `false` | Only an administrator can restore the project. |
| `owner_id` | `uuid` | No | - | FK to `users.id`. Indexed. |
| `created_at` | `timestamptz` | No | `now()` | UTC timestamp. |
| `updated_at` | `timestamptz` | No | `now()` | UTC timestamp. |

**Indexes/constraints**
- `PK_projects_id` primary key on `id`.
- `FK_projects_owner_id_users_id` foreign key `owner_id -> users.id`.
- `IDX_projects_owner_id` index on `owner_id`.
- `IDX_projects_name` index on `name`.
- `IDX_projects_status` index on `status`.
- `CHK_projects_archived_by_admin` only an `ARCHIVED` project can have `archived_by_admin`.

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
| `actor_id` | `uuid` | Yes | - | FK to `users.id`; authenticated actor who performed the action. `NULL` after the account was deleted. |
| `project_id` | `uuid` | Yes | `NULL` | FK to `projects.id`; nullable for non-project/global actions. |
| `action` | `audit_action_enum` | No | - | `CREATE`, `UPDATE`, `DELETE`. |
| `entity_type` | `varchar(64)` | No | - | Affected entity type, e.g. `Project`. |
| `entity_id` | `uuid` | No | - | Affected record ID. |
| `safe_metadata` | `jsonb` | Yes | `NULL` | Optional safe metadata. Sensitive keys (password/token/secret/authorization/cookie/api key/credential) are stripped by `AuditService`. |
| `created_at` | `timestamptz` | No | `now()` | UTC timestamp. |
| `updated_at` | `timestamptz` | No | `now()` | Base entity timestamp; audit rows are treated as immutable records by application convention. |

**Indexes/constraints**
- `PK_audit_logs_id` primary key on `id`.
- `FK_audit_logs_actor_id_users_id` foreign key `actor_id -> users.id` with `ON DELETE SET NULL`.
- `FK_audit_logs_project_id_projects_id` foreign key `project_id -> projects.id` with `ON DELETE SET NULL`.
- `IDX_audit_logs_actor_id`, `IDX_audit_logs_project_id`, `IDX_audit_logs_entity_type`, `IDX_audit_logs_entity_id`, `IDX_audit_logs_created_at`.

**Rules**
- Created only for successful authorized changes in the relevant workflow transaction.
- Unauthorized/rejected/failed requests must not create success audit entries.
- Never stores passwords, password hashes, JWTs, refresh tokens, API keys, Authorization headers, cookies, or other sensitive credentials.

## Relationships

### User 1 — * AuditLog (actor)

- `AuditLog.actor` many-to-one `User`, nullable, `ON DELETE SET NULL`: the record stays when an account is deleted.

### Project 1 — * AuditLog (optional)

- `AuditLog.project` many-to-one `Project`, nullable, `ON DELETE SET NULL` to preserve audit history if a project is physically removed in a future policy.

### ApplicationConnection (`application_connections`)

A website and/or API a developer is authorized to test. Base URLs live on its environments.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `project_id` | `uuid` | No | - | FK to `projects.id`, `ON DELETE CASCADE`. |
| `name` | `varchar(120)` | No | - | Unique per project, ignoring case. |
| `kind` | `connection_kind_enum` | No | - | `WEBSITE`, `API` or `BOTH`. |
| `allowed_hosts` | `text[]` | No | - | Exact hostnames VerityQA may contact; at least one. |
| `status` | `connection_status_enum` | No | `ACTIVE` | `ACTIVE` or `ARCHIVED`. |
| `authorization_confirmed_at` | `timestamptz` | No | - | When the user confirmed they may test the target. |

### Environment (`environments`)

One deployment of a connection, with its own base URL.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `connection_id`, `project_id` | `uuid` | No | - | Composite FK to `application_connections (id, project_id)`, `ON DELETE CASCADE`, so both always agree. |
| `name` | `varchar(80)` | No | - | Display name. |
| `type` | `environment_type_enum` | No | - | `DEVELOPMENT`, `STAGING`, `TESTING` or `PRODUCTION`. |
| `base_url` | `varchar(2048)` | No | - | Normalized; unique per connection. |
| `config_json` | `jsonb` | No | `{}` | Non-secret settings only. |
| `status` | `environment_status_enum` | No | - | `ENABLED` or `DISABLED`. The API creates production environments disabled. |
| `verification_status` | `verification_status_enum` | No | `UNVERIFIED` | Ownership verification, required before performance runs (Phase 10). |
| `verified_at` | `timestamptz` | Yes | `NULL` | Last successful verification. |
| `verification_token` | `varchar(32)` | No | random | What the owner puts in a file on the target. |
| `credentials_encrypted` | `text` | Yes | `NULL` | AES-256-GCM ciphertext of the test account; `select: false`. |

**Relationships:** `Project` 1 — * `ApplicationConnection` 1 — * `Environment`.

### ApiEndpoint (`api_endpoints`)

One API operation, imported from a Postman collection or OpenAPI document or observed during discovery.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | `id` survives re-imports, so it can be cited as evidence. |
| `connection_id`, `project_id` | `uuid` | No | - | Composite FK to `application_connections (id, project_id)`, `ON DELETE CASCADE`. |
| `method` | `http_method_enum` | No | - | `GET`, `POST`, `PUT`, `PATCH` or `DELETE`. |
| `path` | `varchar(1024)` | No | - | Relative to an environment's base URL, with `{name}` parameters. |
| `summary` | `varchar(500)` | Yes | `NULL` | |
| `auth_type` | `varchar(120)` | Yes | `NULL` | Scheme only, such as `bearer`; never a credential. |
| `parameters_json` | `jsonb` | No | `[]` | Path, query, header and cookie parameters. |
| `request_schema_json` | `jsonb` | Yes | `NULL` | Content type, schema and example, with secrets redacted. |
| `response_examples_json` | `jsonb` | No | `[]` | Declared responses, with secrets redacted. |
| `has_scripts` | `boolean` | No | `false` | The Postman request has scripts to review before execution. |
| `source` | `api_endpoint_source_enum` | No | - | `POSTMAN`, `OPENAPI` or `OBSERVED`. |
| `discovery_run_id` | `uuid` | Yes | `NULL` | Run that first observed it, `ON DELETE SET NULL`; null for imported endpoints. |

Unique per connection by method and path, ignoring path-parameter names (`UQ_api_endpoints_connection_method_path`).

**Relationships:** `ApplicationConnection` 1 — * `ApiEndpoint`.

### DiscoveryRun (`discovery_runs`)

One read-only crawl of one environment. Runs are kept as history; starting again creates a new run.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `connection_id`, `project_id` | `uuid` | No | - | Composite FK to `application_connections (id, project_id)`, `ON DELETE CASCADE`. |
| `environment_id` | `uuid` | Yes | - | FK to `environments.id`, `ON DELETE SET NULL`. |
| `base_url` | `varchar(2048)` | No | - | The environment's base URL when the run was created. |
| `start_paths` | `text[]` | No | `{}` | Extra paths to visit. |
| `status` | `discovery_run_status_enum` | No | `QUEUED` | `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED` or `CANCELLED`. |
| `limits_json` | `jsonb` | No | - | The limits that applied. |
| `summary_json` | `jsonb` | Yes | `NULL` | Counts, the limit that stopped the crawl, blocked hosts and skipped links. |
| `error_summary` | `varchar(500)` | Yes | `NULL` | Why the run failed. |
| `started_at`, `completed_at` | `timestamptz` | Yes | `NULL` | |
| `created_by_id` | `uuid` | Yes | - | FK to `users.id`, `ON DELETE SET NULL`. |

`UQ_discovery_runs_active_environment` allows one queued or running run per environment.

### DiscoveredPage (`discovered_pages`)

One page seen by one run. `created_at` is the spec's `discoveredAt`.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `discovery_run_id`, `connection_id`, `project_id` | `uuid` | No | - | Composite FK to `discovery_runs`, `ON DELETE CASCADE`. |
| `url` | `varchar(2048)` | No | - | Unique per run; secret-looking query values are redacted. |
| `path` | `varchar(1024)` | No | - | |
| `title` | `varchar(500)` | Yes | `NULL` | |
| `status` | `discovered_page_status_enum` | No | - | `ACCESSIBLE`, `PROTECTED`, `REDIRECTED` or `INACCESSIBLE`. |
| `http_status` | `smallint` | Yes | `NULL` | |
| `detail` | `varchar(2048)` | Yes | `NULL` | Why it is not accessible, or where it redirected to. |
| `depth` | `smallint` | No | - | Links followed to reach it. |
| `page_type`, `module_candidate` | `varchar(60)` | Yes | `NULL` | Guesses from the page's structure, not facts. |
| `elements_json` | `jsonb` | Yes | `NULL` | Headings, links, buttons, forms, fields and landmarks. No field values. |

**Relationships:** `ApplicationConnection` 1 — * `DiscoveryRun` 1 — * `DiscoveredPage`; `DiscoveryRun` 1 — * observed `ApiEndpoint`.

### Requirement (`requirements`)

What a developer wants tested, in their own words, with its approved scope.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `project_id` | `uuid` | No | - | FK to `projects.id`, `ON DELETE CASCADE`. |
| `description` | `text` | No | - | The developer's text. |
| `modules` | `text[]` | No | `{}` | Modules in scope; only the developer adds to it. |
| `declined_modules` | `text[]` | No | `{}` | Suggested modules the developer left out. |
| `test_types` | `test_type_enum[]` | No | - | At least one. |
| `source` | `requirement_source_enum` | No | `DEVELOPER` | |
| `status` | `requirement_status_enum` | No | `DRAFT` | `DRAFT`, `APPROVED` or `ARCHIVED`. |
| `created_by_id`, `approved_by_id` | `uuid` | Yes | - | FKs to `users.id`, `ON DELETE SET NULL`. |
| `approved_at` | `timestamptz` | Yes | `NULL` | When the current scope was approved. |

`CHK_requirements_approved_scope` requires an approval time and at least one module on approved requirements.

**Relationships:** `Project` 1 — * `Requirement`.

### PlanningRun (`planning_runs`)

One request to the local AI model for draft test cases.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `project_id` | `uuid` | No | - | FK to `projects.id`, `ON DELETE CASCADE`. |
| `requirement_id` | `uuid` | No | - | FK to `requirements.id`, `ON DELETE CASCADE`. |
| `status` | `planning_run_status_enum` | No | `QUEUED` | `QUEUED`, `RUNNING`, `COMPLETED`, `FAILED` or `CANCELLED`. |
| `config_json` | `jsonb` | No | - | Model tag, prompt version and limits. Never the prompt. |
| `summary_json` | `jsonb` | Yes | `NULL` | Drafts created and refused, skipped modules, the model's questions. |
| `error_summary` | `varchar(500)` | Yes | `NULL` | Safe to show. |
| `started_at`, `completed_at` | `timestamptz` | Yes | `NULL` | |
| `created_by_id` | `uuid` | Yes | - | FK to `users.id`, `ON DELETE SET NULL`. |

`UQ_planning_runs_active_requirement` allows one queued or running run per requirement.

### TestCase (`test_cases`)

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `project_id` | `uuid` | No | - | FK to `projects.id`, `ON DELETE CASCADE`. |
| `requirement_id`, `planning_run_id` | `uuid` | Yes | - | Where it came from. `ON DELETE SET NULL`. |
| `target_page_id`, `target_endpoint_id` | `uuid` | Yes | - | Evidence in `discovered_pages` or `api_endpoints`. `ON DELETE SET NULL`. |
| `module` | `varchar(60)` | No | - | |
| `title` | `varchar(200)` | No | - | |
| `description`, `expected_result` | `text` | Yes | - | |
| `type` | `test_type_enum` | No | - | |
| `priority` | `test_case_priority_enum` | No | `MEDIUM` | `HIGH`, `MEDIUM` or `LOW`. |
| `preconditions_json`, `input_data_json`, `steps_json`, `assertions_json` | `jsonb` | No | `[]` | Steps and assertions use a fixed list of actions (see `docs/API.md`). |
| `assumptions_json` | `jsonb` | No | `[]` | What the evidence does not confirm. |
| `status` | `test_case_status_enum` | No | `DRAFT` | `DRAFT`, `APPROVED`, `REJECTED` or `ARCHIVED`. |
| `generated_by` | `test_case_author_enum` | No | `DEVELOPER` | `AI`, `TEMPLATE` or `DEVELOPER`. |
| `rejection_reason` | `varchar(500)` | Yes | `NULL` | |
| `reviewed_at`, `reviewed_by_id` | | Yes | `NULL` | Last approval or rejection; cleared by an edit. |
| `created_by_id` | `uuid` | Yes | - | FK to `users.id`, `ON DELETE SET NULL`. |

`CHK_test_cases_approved` requires a review time, a step and an assertion on approved test cases.

**Relationships:** `Requirement` 1 — * `PlanningRun` 1 — * `TestCase`; `Requirement` 1 — * `TestCase`; `DiscoveredPage` and `ApiEndpoint` 1 — * `TestCase`.

### TestRun (`test_runs`)

One execution of approved test cases against one environment. A rerun is a new row.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `connection_id`, `project_id` | `uuid` | No | - | Composite FK to `application_connections (id, project_id)`, `ON DELETE CASCADE`. |
| `environment_id` | `uuid` | Yes | - | FK to `environments.id`, `ON DELETE SET NULL`. |
| `base_url` | `varchar(2048)` | No | - | The environment's base URL when the run was created. |
| `status` | `test_run_status_enum` | No | `QUEUED` | `QUEUED`, `PREPARING`, `RUNNING`, `PASSED`, `FAILED`, `PARTIAL`, `CANCELLED` or `ERROR`. |
| `scope_json` | `jsonb` | No | - | The chosen modules and test types. |
| `config_json` | `jsonb` | No | - | Environment name and type, browser and limits. |
| `total_tests` | `integer` | No | - | At least 1. |
| `summary_json` | `jsonb` | Yes | `NULL` | Results by status, set when the run ends. |
| `error_summary` | `varchar(500)` | Yes | `NULL` | Safe to show. |
| `started_at`, `completed_at` | `timestamptz` | Yes | `NULL` | |
| `created_by_id` | `uuid` | Yes | - | FK to `users.id`, `ON DELETE SET NULL`. |

`UQ_test_runs_active_environment` allows one active run per environment.

### TestResult (`test_results`)

One test in one run, created together with the run.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `test_run_id` | `uuid` | No | - | FK to `test_runs.id`, `ON DELETE CASCADE`. |
| `test_case_id` | `uuid` | Yes | - | FK to `test_cases.id`, `ON DELETE SET NULL`. |
| `position` | `smallint` | No | - | Order; unique per run. |
| `snapshot_json` | `jsonb` | No | - | The approved test as it was when the run was created. |
| `status` | `test_result_status_enum` | Yes | `NULL` | `PASSED`, `FAILED`, `BLOCKED`, `SKIPPED` or `INCONCLUSIVE`; null until it ends. |
| `attempts` | `smallint` | No | `0` | More than one means a technical retry. |
| `started_at` | `timestamptz` | Yes | `NULL` | |
| `duration_ms` | `integer` | Yes | `NULL` | |
| `error_summary` | `varchar(1000)` | Yes | `NULL` | Why it did not pass, with secrets removed. |
| `metrics_json` | `jsonb` | Yes | `NULL` | Outcome and timing of every step and check. |
| `ai_analysis_json` | `jsonb` | Yes | `NULL` | The AI model's opinion about a failure. Never changes `status`. |

### EvidenceArtifact (`evidence_artifacts`)

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `test_result_id` | `uuid` | Yes | - | FK to `test_results.id`, `ON DELETE CASCADE`. |
| `performance_run_id` | `uuid` | Yes | - | FK to `performance_runs.id`, `ON DELETE CASCADE`. |
| `kind` | `evidence_kind_enum` | No | - | `SCREENSHOT`, `TRACE`, `LOG` or `METRICS`. |
| `storage_path` | `varchar(255)` | No | - | Unique; relative to the storage folder. `select: false`. |
| `content_type` | `varchar(100)` | No | - | |
| `size_bytes` | `integer` | No | - | |
| `sha256` | `char(64)` | No | - | |

`CHK_evidence_artifacts_owner` requires exactly one of the two owners.

**Relationships:** `ApplicationConnection` and `Environment` 1 — * `TestRun` 1 — * `TestResult` 1 — * `EvidenceArtifact`; `TestCase` 1 — * `TestResult`.

### PerformanceRun (`performance_runs`)

One k6 run against one verified environment. A rerun is a new row. Kept apart from `test_runs` because it has no test cases and stores measurements instead.

| Column | Type | Nullable | Default | Notes |
|---|---|---:|---|---|
| `id`, `created_at`, `updated_at` | | No | | As in the other tables. |
| `connection_id`, `project_id` | `uuid` | No | - | Composite FK to `application_connections (id, project_id)`, `ON DELETE CASCADE`. |
| `environment_id` | `uuid` | Yes | - | FK to `environments.id`, `ON DELETE SET NULL`. |
| `base_url` | `varchar(2048)` | No | - | The environment's base URL when the run was created. |
| `type` | `performance_type_enum` | No | - | `LOAD`, `STRESS`, `SPIKE`, `SOAK` or `CAPACITY`. |
| `status` | `performance_run_status_enum` | No | `QUEUED` | `QUEUED`, `RUNNING`, `PASSED`, `FAILED`, `CANCELLED` or `ERROR`. |
| `config_json` | `jsonb` | No | - | Users, rate, times, pass mark and the requests. No secrets. |
| `results_json` | `jsonb` | Yes | `NULL` | Totals, results per step and endpoint, timeline, and the limits of the load generator. |
| `ai_analysis_json` | `jsonb` | Yes | `NULL` | The AI model's opinion. Never changes `status`. |
| `error_summary` | `varchar(500)` | Yes | `NULL` | Safe to show. |
| `started_at`, `completed_at` | `timestamptz` | Yes | `NULL` | |
| `created_by_id` | `uuid` | Yes | - | FK to `users.id`, `ON DELETE SET NULL`. |

`UQ_performance_runs_active_environment` allows one active run per environment.

**Relationships:** `ApplicationConnection` and `Environment` 1 — * `PerformanceRun` 1 — * `EvidenceArtifact`.

## Migrations

- `1764067572000-InitialDatabaseFoundation.ts` - baseline DB foundation (`pgcrypto` extension).
- `1764067573000-CreateUserAndProject.ts` - creates enums, `users`, `projects`, indexes, and FK.
- `1764067574000-CreateAuditLogs.ts` - creates `audit_action_enum`, `audit_logs`, indexes, and FKs.
- `1764067575000-DropRedundantUserEmailIndex.ts` - drops the index that duplicated `UQ_users_email`.
- `1764067576000-CreateConnectionsAndEnvironments.ts` - creates `application_connections`, `environments` and their enums, constraints and indexes.
- `1764067577000-CreateApiEndpoints.ts` - creates `api_endpoints`, its enums and indexes.
- `1764067578000-CreateDiscovery.ts` - creates `discovery_runs` and `discovered_pages`, and links observed endpoints to their run.
- `1764067579000-CreateRequirements.ts` - creates `requirements` and its enums.
- `1764067580000-CreateTestCases.ts` - creates `planning_runs` and `test_cases` and their enums.
- `1764067581000-CreateTestRuns.ts` - creates `test_runs`, `test_results` and `evidence_artifacts` and their enums.
- `1764067582000-CreatePerformanceRuns.ts` - creates `performance_runs` and its enums, lets evidence belong to a performance run, and gives every environment a verification token.
- `1764067583000-AddProjectArchivedByAdmin.ts` - adds `projects.archived_by_admin`.
- `1764067584000-KeepAuditLogsOfDeletedUsers.ts` - lets accounts be deleted while their audit records stay.
- `1764067585000-AddGoogleAndEmailConfirmation.ts` - adds Google sign-in and confirmed addresses to `users`, and creates `pending_registrations`.

`synchronize` remains `false`; schema changes are applied through TypeORM migrations.

## Controlled Admin Seed

- Script: `server/src/database/seeds/seed-admin.ts` (`npm run seed:admin`).
- Requires `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD` env vars; skips if not set. The password must follow the rules for new accounts.
- Optional: `ADMIN_SEED_NAME`, `ADMIN_SEED_BCRYPT_ROUNDS`.
- Creates an `ADMIN`/`ACTIVE` user only if email does not exist.
- Password is hashed with `bcrypt` before storage. No reusable admin password is hardcoded in the repository.
- This is a controlled bootstrap mechanism, not a public registration endpoint.

## Demo Accounts Seed

- Script: `server/src/database/seeds/seed-demo.ts` (`npm run seed:demo`).
- Creates `developer@demo.verityqa.test` (`DEVELOPER`) and `admin@demo.verityqa.test` (`ADMIN`), both with the password in `DEMO_PASSWORD`. Existing accounts are not changed.
- Refuses to run without a valid `DEMO_PASSWORD`, or with `NODE_ENV=production`.
