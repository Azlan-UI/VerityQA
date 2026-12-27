# VerityQA — Project Specification

**Status:** Specification. Revised 2026-12-18 to adopt the owner's expanded product definition. Implementation status is tracked in `docs/IMPLEMENTATION_PLAN.md` §7, not here.

**Sources (in order of precedence):**

1. `docs/PRODUCT_DEFINITION.md` — expanded product definition supplied by the project owner on 2026-12-18 (preserved verbatim). It adds performance/load/capacity testing with k6, new entities, endpoints, screens, test categories and result statuses. **Where it differs from the DOCX, it prevails.**
2. `docs/VerityQA_OpenCode_Project_Context.docx` — original project-context document (SHA-256 `69D58B0524E452E1B650244E4E77D0ACA9C8351CDA71153D228A6640131EE1E8`). It remains authoritative for every detail the expanded definition does not change.

**Extraction verified:** 377 paragraphs, 23 tables, 1 section, header and footer present, no embedded images, no text boxes/shapes. The complete DOCX text and every table were extracted and are represented in this document. See §21 for the source-coverage map.

**Authority:** This document is the structured technical understanding of both sources. Requirements added or changed by the project owner are marked **[Owner decision]**; those adopted from the 2026-12-18 definition are marked **[Owner decision 2026-12-18]**. Missing details must not be guessed; they are recorded in §20.

---

## 0. Binding stack and scope decisions

**Project profile (source document Table 1):**

| Field | Value |
| --- | --- |
| Project type | Full-stack web application with AI-assisted discovery and automated testing |
| Required academic stack | React.js · Node.js · NestJS · PostgreSQL · TypeORM |
| Automation stack | Crawlee · Playwright · Newman · axe-core · k6 **[Owner decision 2026-12-18]** |
| AI approach | Local Ollama runtime with Qwen3.5 4B (`qwen3.5:4b`); no paid AI API required for the platform runtime |
| Prepared for | CS-301L Semester Project |
| Document date | 24 November 2026 (DOCX); revised 18 December 2026 (expanded definition) |

These decisions are non-negotiable for VerityQA:

| Area | Decision |
| --- | --- |
| Frontend | React.js with React Router, Context API, reusable components, controlled forms and responsive screens. |
| Backend | Node.js with NestJS modules, controllers, services, DTOs, guards and dependency injection. |
| Database | PostgreSQL. |
| ORM | TypeORM with entities, relations, repositories and migrations. **Prisma is not selected and must never replace TypeORM.** |
| Authentication | JWT-protected APIs and bcrypt password hashing. |
| Roles | `ADMIN` and `DEVELOPER`, enforced by server-side NestJS guards. |
| Website discovery | Crawlee with Playwright (including `PlaywrightCrawler` for JavaScript-rendered pages). |
| API execution | Newman for approved Postman collections; controlled HTTP runner for supported generated API checks. |
| API parsing | Postman Collection SDK for collections; an OpenAPI parser for OpenAPI documents in JSON or YAML. **[Owner decision 2026-12-18]** |
| Performance testing | k6 (open-source, self-hosted) for load, stress, spike, soak and capacity tests. Playwright is not a load-testing tool. k6 Cloud and other paid load services are not permitted. **[Owner decision 2026-12-18]** |
| Accessibility testing | axe-core, run through Playwright as a selectable test type. |
| Background jobs | BullMQ with Redis. |
| In-product AI | Local Ollama runtime with Qwen3.5 4B (`qwen3.5:4b`). No paid AI API is required or permitted as a core dependency. |
| Development AI only | Coding assistants used while building VerityQA — currently Claude Opus 5.5 (Claude Code); originally DeepSeek V4.1 Flash in OpenCode — are development tools only. They are **not** the platform runtime AI and must never be integrated into the application. **[Owner decision 2026-12-18]** |
| Open-source constraint | The application must not depend on paid AI APIs or paid testing services. Ollama is configurable as a locally running service; the reliable no-cost demo path is local Docker-based deployment when approved. |

The source document's explicit stack warning is preserved: the project does **not** substitute Express for NestJS or Prisma for TypeORM. It follows the CS-301L brief (ReactJS, Node.js with NestJS, PostgreSQL with TypeORM, Postman, Git/GitHub and GitHub Actions).

The academic CS-301L requirements are treated as minimum acceptance criteria. The product features beyond those minimums are organized into an achievable MVP; later enhancements are explicitly out of scope for the first demo.

**Revision summary (2026-12-18) [Owner decision 2026-12-18]:** VerityQA is now positioned as an AI-assisted software testing, **API validation, performance analysis** and quality-assurance platform. The changes adopted from `docs/PRODUCT_DEFINITION.md` are:

- Performance, load, stress, spike, soak and capacity testing with k6 becomes a core module (§5.16), with its own screen, endpoints and reports. It is sequenced after functional execution (see `docs/IMPLEMENTATION_PLAN.md`).
- A dedicated API testing and validation engine scope (§5.15).
- New entities: `Environment`, `DiscoveryRun` and `EvidenceArtifact` (§11).
- An expanded API surface (§12) and twelve screens (§13).
- Expanded test categories (§9.1) and an `INCONCLUSIVE` result status (§9.3).
- OpenAPI YAML import and capture of browser-generated network requests during discovery (§5.4, §5.5).
- Broader administration: system activity, testing infrastructure monitoring and admin summaries (§3, §5.13).
- Optional real-visitor analytics and infrastructure metrics, available only when the user connects a monitoring source (later).

---

## 1. Product definition, vision and positioning

VerityQA is an AI-assisted software testing, API validation, performance analysis and quality-assurance platform for developers. A user creates a project, connects an application through an authorized website URL and/or imported API definitions, and asks the platform to discover the application's visible structure and API surface.

The platform builds an inventory of pages, forms, controls, links and API operations, then recommends areas that deserve testing. The user can accept recommendations, select modules, or describe a custom testing requirement in natural language.

The AI layer converts available evidence and user instructions into structured, reviewable test cases. After approval, dedicated runners execute browser, API and performance tests. Results, screenshots, logs, traces and performance metrics are saved so the developer can understand failures, observe how the application behaves under simulated concurrent traffic, and re-run tests after changes.

**Positioning:** A developer-focused AI-assisted testing workspace that combines application discovery, test planning, browser automation, API testing, performance/load testing and evidence-based failure analysis. AI assists the workflow; deterministic tools perform the actual checks and measurements.

**Tagline:** VerityQA: Discover. Test. Validate. Analyze.

**Vision:** Make useful software testing easier to start by helping developers understand what their application exposes, what should be tested, how to execute those tests and what evidence supports each failure.

### 1.1 Main objectives

- Allow a developer to register an authorized deployed website as a test target.
- Allow the developer to import a Postman collection and/or OpenAPI document to describe API operations.
- Discover accessible pages and UI elements using a crawler and real browser automation.
- Use a local open-weight language model to recommend test areas and generate structured test scenarios without a paid model API.
- Allow the developer to select modules and test types or supply custom natural-language requirements.
- Execute approved web tests with Playwright and API collections with Newman or a controlled API runner.
- Validate API availability, correctness, response structures and response times. **[Owner decision 2026-12-18]**
- Evaluate behavior under simulated concurrent users with k6, and identify bottlenecks, failure points and the highest tested load that meets configured thresholds. **[Owner decision 2026-12-18]**
- Store test evidence and provide understandable reports, historical comparisons and failure explanations.
- Meet the semester project's authentication, roles, database, REST API, audit trail, Postman testing, CI and delivery requirements.

### 1.2 Product boundary

The first version focuses on authorized web applications and HTTP APIs. It does not promise complete testing of every mobile, desktop, native, hardware or distributed system. It does not claim that a crawler can infer all business rules from a homepage. Protected pages, role-specific journeys and business rules require a supplied test account, API definition or developer-provided requirement.

Performance results describe the application **under the tested conditions only**. VerityQA does not claim an exact universal production capacity: real capacity depends on infrastructure, deployment configuration, database resources, network conditions and traffic patterns, and the load generator's own resources limit what it can measure. A website URL alone does not reveal real visitor counts; real-visitor data requires a connected analytics or monitoring source. **[Owner decision 2026-12-18]**

---

## 2. Problem statement and proposed solution

### 2.1 Problem statement

Developers often need to test several layers of an application: navigation, forms, validation, authentication, user workflows and API behavior. Writing and maintaining these tests takes time and testing knowledge. Small teams may not know which areas deserve priority, may miss negative or edge cases, and may have difficulty understanding test failures from raw logs.

They also struggle to test behavior under concurrent user activity: to learn how much traffic an application can handle before it degrades, and which endpoints become slow, start failing or become bottlenecks first. **[Owner decision 2026-12-18]**

### 2.2 Proposed solution

VerityQA combines deterministic discovery and execution tools with a local AI assistant:

- Crawlee and Playwright collect evidence about a website.
- Postman and OpenAPI imports describe API operations.
- The local AI model uses this evidence plus the developer's requirements to recommend test cases.
- The developer reviews the plan before the test runner executes it.
- k6 measures behavior under simulated concurrent traffic within approved limits. **[Owner decision 2026-12-18]**

### 2.3 In scope for the planned MVP

- User registration/login/logout and two roles: `ADMIN` and `DEVELOPER`.
- Project creation, update, listing and deletion, with project ownership checks.
- Website URL registration and safe same-origin page discovery.
- Application connections with separate environments (development, staging, testing). **[Owner decision 2026-12-18]**
- Postman collection import and OpenAPI document import (JSON or YAML).
- Discovery summaries for pages, forms, visible controls, observed network requests and API operations.
- Local AI-assisted testing recommendations and structured test-case generation.
- Test case create, edit, approve, reject and archive operations.
- Custom test-run configuration for modules, test types and natural-language instructions.
- Browser test execution, API test execution and validation, and persisted run reports with evidence artifacts.
- Performance testing (load, stress, spike, soak, capacity) with k6 against authorized targets, within enforced limits, with stored metrics and bottleneck reports. Sequenced after functional execution. **[Owner decision 2026-12-18]**
- Reports, dashboard and testing history, including historical comparison. **[Owner decision 2026-12-18]**
- Server-side audit logging for important create/update/delete workflows.
- Postman collection with at least 10 API tests, GitHub Actions checks and a reproducible demo.

### 2.4 Later enhancements (not required for the first demo)

- A local developer agent/CLI to test applications bound to localhost without exposing them publicly.
- Visual regression comparisons and cross-browser execution across more browser engines.
- Scheduled regression runs and GitHub pull-request integration.
- Coverage mapping between user stories, requirements and test cases.
- Real-visitor analytics from a connected analytics/monitoring source, shown alongside synthetic performance results. **[Owner decision 2026-12-18]**
- Infrastructure metrics (CPU, memory, database connections/queries, network, queue saturation) for the tested application, when the user provides a monitoring source. **[Owner decision 2026-12-18]**
- More advanced autonomous test repair or locator suggestions.

Moved into scope by the 2026-12-18 revision: load/performance testing (now k6, §5.16) and accessibility testing with axe-core (now a selectable test type, §9.1). Whether accessibility is required for the first demo remains open (§20 item 20).

---

## 3. Actors, roles and permissions

| Role | Responsibilities | Permissions |
| --- | --- | --- |
| `DEVELOPER` | Creates projects, connects authorized applications and environments, imports API definitions, writes requirements, generates and reviews test plans, and starts functional, API and performance runs. | Manage own projects and project resources; configure test and performance runs; view results, evidence and history; manage own profile. |
| `ADMIN` | Maintains platform accounts, monitors projects, system activity and testing infrastructure, and reviews platform audit activity. **[Owner decision 2026-12-18]** | View/manage user accounts and account status; view platform audit log; view projects and system-level activity; view administrative summaries; moderate or disable abusive projects. Does not automatically receive secrets or application credentials. |

- For a team collaboration extension, project-level membership can be added later (`OWNER`, `EDITOR`, `VIEWER`).
- For the academic minimum, the global `ADMIN` and `DEVELOPER` roles provide two distinct permission levels.
- NestJS guards must enforce permissions on the server. Hiding a button in React is not authorization.

---

## 4. End-to-end product workflows

### 4.1 New project and application connection

1. Developer signs in and creates a project with a name and description.
2. Developer registers a target environment (for example staging) and an authorized base URL.
3. The backend validates the URL, resolves and checks network targets, and records the allowed host scope.
4. Developer starts website discovery. The discovery job is queued rather than blocking the HTTP request.
5. Crawlee/Playwright visit permitted pages and collect page metadata and visible UI structure.
6. Developer optionally uploads a Postman collection or OpenAPI file. The import service parses it and records API operations.
7. The discovery summary displays pages and endpoints found, with warnings for protected or inaccessible areas.

### 4.2 AI recommendation and test generation

1. Developer selects discovered modules (for example Authentication and Checkout) or enters custom requirements.
2. The system compares the custom requirement with discovered pages and API operations.
3. If the custom requirement implies an unselected module (for example "add/update/remove cart items" implies Shopping Cart), the system recommends adding it and explains why.
4. The AI service receives a compact evidence bundle and returns structured test scenarios in a defined JSON schema.
5. Backend validation rejects malformed or unsupported actions.
6. The user can edit, approve or discard each test case.
7. Only approved test cases can be added to an execution run.

### 4.3 Example test-run configuration

Example based on the agreed product discussion: selected modules are Authentication and Checkout; test types are Functional and Negative/Edge Cases; custom requirement is "Test whether users can add products to their cart, update quantities and remove products." The platform detects that Shopping Cart is also required, recommends adding it, and asks the user to approve the expanded scope.

| Configuration field | Example value |
| --- | --- |
| Scope type | Custom |
| Selected modules | Authentication; Checkout |
| Inferred module recommendation | Shopping Cart (must be approved by the developer) |
| Test types | Functional; Negative; Edge Cases |
| Custom requirement | Add products to cart, update quantities and remove products. |
| Environment | Staging / approved test environment |
| Browser | Chromium for MVP |
| Execution mode | Sequential initially; parallel execution only after isolation is reliable |

### 4.4 Execution and results

- The API creates a `TestRun` record with status `QUEUED` and enqueues a background job.
- A worker loads approved cases and dispatches browser tests to Playwright and API tests to Newman or the safe API runner.
- The runner saves status, duration, request/response metadata (with secrets removed), console output, screenshots and trace references.
- The result analyzer sends sanitized failure evidence to the local LLM and receives a probable explanation and suggested investigation steps.
- The report clearly separates observed facts from AI hypotheses and lets the developer re-run failed cases.

### 4.4a Performance testing workflow [Owner decision 2026-12-18]

1. The developer opens a project with an authorized, verified environment and chooses a performance test type: load, stress, spike, soak or capacity.
2. The developer configures virtual users, concurrency limit, ramp-up, duration, requests per user, the interaction sequence (approved endpoints or steps), think time and acceptance thresholds (for example p95 latency and error rate). Values are checked against server-enforced caps.
3. The backend confirms ownership, target authorization and verification, and the environment policy. Production targets stay disabled unless explicitly enabled. It then creates a run record in `QUEUED` and enqueues a BullMQ job.
4. A dedicated, resource-limited k6 worker runs a script **generated by VerityQA from a fixed template** using the validated configuration. No model-generated or user-supplied script code is executed.
5. The worker stores aggregated metrics: virtual users, requests, request rate, successes and failures, error rates, average/median/p90/p95/p99 latency, throughput, timeouts and per-endpoint latency over time. It also stores the load generator's own resource limits.
6. The report shows the highest tested load that met the configured thresholds, where degradation began and which endpoints degraded first. It separates observed failures from AI-suggested explanations, and states the limitations of the test environment.
7. Each performance run is immutable history and can be compared with earlier runs.

### 4.5 Canonical 21-step workflow and system hand-offs

A stage is not complete merely because the AI generated text. The specified database records, validation checks and approval gates are part of the workflow.

1. **Account and project creation.** The developer registers or signs in. The NestJS Auth module verifies credentials, bcrypt hashes passwords, JWT/guards protect APIs, and the developer creates a `Project`. The project row is linked to its owner. Successful project creation generates an `AuditLog` entry.
2. **Application target registration.** The developer selects Website, API specification, or both. For a website, the developer supplies an authorized base URL and environment (development, staging or testing; staging/test by default; `Environment` records per §11 **[Owner decision 2026-12-18]**). For APIs, the developer may import a Postman Collection JSON file or OpenAPI document. `ApplicationConnection` records store the project, target kind, base URL, environment and allowed-host scope; secrets are not stored in plaintext.
3. **Target validation and safety gate.** Before a remote discovery job starts, the backend validates URL scheme and hostname, resolves DNS, blocks loopback/private/link-local/cloud-metadata addresses, enforces the approved host allowlist, and repeats checks after redirects and DNS changes. The developer confirms authorization. Production targets remain disabled by default. Localhost URLs are not sent to a cloud crawler; they require a local agent in a later phase.
4. **Discovery job creation.** The API creates a `DiscoveryRun` (or equivalent job record) with status `QUEUED` and submits a bounded job to BullMQ. The HTTP request returns promptly with the job/run identifier. The frontend can poll status or receive updates; the crawler does not run inside the request-response cycle.
5. **Website page discovery.** Crawlee starts from the approved base URL, optional sitemap and developer-supplied routes. The crawler follows same-origin links by default and applies maximum depth, page count, request rate and time limits. It records redirects, HTTP outcomes and inaccessible pages. It does not submit forms or trigger business actions during discovery.
6. **Browser and UI inspection.** For permitted pages, Playwright loads the page and collects route, title, headings, links, navigation landmarks, buttons, forms, input types, labels, accessible roles/names and visible interactive controls. It also records the browser-generated network requests the page makes while loading (method, URL/path, status, content type), with secrets redacted, as candidate API endpoints **[Owner decision 2026-12-18]**. Observing requests is passive: discovery never submits forms or triggers actions to cause requests. The system stores normalized `DiscoveredPage` records and associated UI metadata/evidence IDs. Dynamic or protected routes that cannot be reached are explicitly marked unknown or inaccessible.
7. **API collection/specification import.** The Postman Collection SDK/schema parser or OpenAPI parser reads folders, methods, paths, parameters, authentication definitions, request bodies, schemas, examples and declared responses. `ApiEndpoint` records are created or updated. Import is metadata extraction only: it does not execute every endpoint and does not assume that an example response is the true runtime response.
8. **Evidence inventory normalization.** The backend normalizes page paths and API operations, removes duplicate records, associates pages/endpoints with the project and assigns stable evidence IDs. It groups candidates into likely modules such as Authentication, Catalog, Shopping Cart, Checkout, Profile and Admin. A module classification is a candidate, not proof that the full business workflow works.
9. **Developer requirements and requested scope.** The developer enters natural-language requirements, selects all or specific modules, chooses test types and can add custom instructions. The system stores the `Requirement` record and its author. Test types follow §9.1: Functional, API, Negative, Edge Case, Integration, Regression, Browser/UI, Accessibility, and the performance types Load, Stress, Spike, Soak and Capacity **[Owner decision 2026-12-18]**. Visual Regression remains a later enhancement.
10. **Dependency and scope reconciliation.** The backend compares selected modules and custom requirements with the discovered page/API inventory. For example, "add products to cart, update quantities and remove products" implies Shopping Cart even if the user selected only Authentication and Checkout. VerityQA explains the dependency and asks for confirmation before expanding execution scope. It must not silently add modules or claim an inferred feature exists without evidence.
11. **Evidence-bundle construction.** The AI planning service builds a compact evidence bundle for the selected modules only. It includes relevant pages, visible controls, API endpoint definitions, request/response schemas, user requirements, previous approved cases and gaps. It excludes passwords, bearer tokens, API keys, raw secret headers and unrelated personal data. The bundle is sent to the local Ollama Qwen3.5 4B provider.
12. **AI recommendations and structured test generation.** The model returns candidate modules, test-area recommendations, rationale, priority, uncertainty and structured test cases. Each case includes a title, module, type, priority, preconditions, action steps, expected result, target page or endpoint, safe test-data description and evidence IDs. The model does not return arbitrary executable code. Output is stored as `DRAFT`/`AI_GENERATED`, not as an approved test.
13. **Backend validation and evidence verification.** NestJS validates the model response against DTOs and a JSON schema. The service checks that each evidence ID exists in the current project, target pages/endpoints are in scope, actions belong to the allowlisted test DSL, required preconditions exist and duplicate cases are removed. Invalid or unsupported cases are rejected or returned for correction; the backend does not trust model output simply because it is valid JSON.
14. **Developer review and approval.** The developer reviews suggested modules, rationale and each test case. They may create, edit, approve, reject or archive cases. The UI distinguishes discovered facts, developer-provided requirements and AI assumptions. Only cases with status `APPROVED` are eligible for a `TestRun`. Approval actions are recorded in the audit trail where configured.
15. **Test-run configuration.** The developer selects all/selected/custom scope, approved modules, test types, target environment, browser (Chromium for MVP), execution mode, timeouts, bounded retry policy and test-data references. Risky workflows require a staging/test target, dedicated test account, sandbox payment credentials and explicit confirmation. Execution is sequential by default.
16. **Run validation and queueing.** The backend verifies project ownership/role, target allowlist, approved test cases, environment readiness, test credentials and runner availability. It creates a `TestRun` in `QUEUED` state, stores the immutable run configuration/snapshot and enqueues the work in BullMQ. The API returns the run ID and status.
17. **Browser/API execution.** The worker dispatches browser actions to Playwright and approved Postman collections to Newman. Generated API assertions may use a controlled HTTP runner. The runner translates only the allowlisted action DSL into browser/API operations; it never evaluates arbitrary JavaScript, shell commands or filesystem paths supplied by the model. Each test produces a result status, duration, logs and evidence references.
18. **Failure evidence capture and redaction.** The runner captures relevant screenshots, Playwright traces, browser console output, HTTP status and sanitized request/response metadata. Passwords, bearer tokens, cookies, API keys and secret headers are redacted before persistence. Evidence is attached to `TestResult` records and stored in a controlled artifact location.
19. **AI failure analysis.** For a failed or blocked case, the analysis service sends only sanitized evidence and the original expected behavior to Ollama. The result contains observed facts, a probable cause, supporting evidence references, confidence/uncertainty and suggested investigation steps. The UI labels this as a hypothesis unless the evidence directly proves the cause. AI analysis never changes application code or marks a test passed.
20. **Report, history and rerun.** The report shows passed/failed/blocked/skipped/inconclusive counts, per-module outcomes, duration, artifacts, AI analysis and comparison with earlier runs. The developer can fix the application, edit a test case, approve a revised case and rerun selected failures. Each run remains immutable history; reruns create new `TestRun`/`TestResult` records rather than overwriting prior evidence.
21. **Audit and administration.** Successful create/update/delete operations for configured important workflows write `AuditLog` records with actor, action, entity type/ID and timestamp. Unauthorized changes do not create success audit entries. `ADMIN` can review audit records; `DEVELOPER` cannot access administrative audit endpoints. Secrets are never placed in audit metadata.

---

## 5. Core modules and feature requirements

### 5.1 Authentication and user management

Registration, login, logout, password hashing with bcrypt, JWT access tokens (session/token handling), current-user profile, role metadata and protected routes. NestJS guards enforce `ADMIN`/`DEVELOPER` permissions. Passwords and tokens are never returned in API responses or audit logs.

### 5.2 Project/workspace management

Create, list, search, filter, view, update and delete projects. Store project owner, description, status and timestamps. A project contains its website, application connections, environments, requirements, discovery information, test cases, execution history and reports. A developer can access only projects they own unless later added as a member. Every important write action creates an audit record. A project is archived first and can then be deleted for good by its owner (§20 item 7).

### 5.3 Application connections and environments

Register a connected application (website and/or API) and its environments: development, staging and testing, each with its own base URL and configuration. Production is disabled by default. Store authorized domains (allowed host scope), linked API definitions and non-secret environment-specific configuration. Credentials for test accounts must be encrypted or supplied through a secure local environment; do not save plaintext passwords. **[Owner decision 2026-12-18]** adds `Environment` as its own entity (§11). **[Owner decision 2026-12-19]** A connection has many environments, and test-account credentials are encrypted with AES-256-GCM (§20 items 3 and 29).

### 5.4 Website discovery engine

Seed discovery from the entered URL, optional sitemap and developer-supplied routes. Crawl same-origin links within limits. Use Playwright for JavaScript-rendered pages. Extract route, title, links, forms, input labels/types, buttons, search/filter interfaces, login/registration interfaces, navigation landmarks and visible interactive elements. Passively record browser-generated network requests as candidate API endpoints. Each discovery session is a `DiscoveryRun` with status, limits, timestamps and errors. **[Owner decision 2026-12-18]**

### 5.5 API import and endpoint discovery

Accept Postman Collection JSON (parsed with the Postman Collection SDK) and OpenAPI documents in JSON or YAML (parsed with an OpenAPI parser). Parse names/descriptions, methods (GET, POST, PUT, PATCH, DELETE), paths, required parameters, headers, auth schemes, request bodies, schemas, expected responses, response examples and validation requirements. Merge them with endpoints observed during discovery into one API inventory linked to the project and application. The import step is metadata extraction; it must not send requests to imported endpoints automatically. **[Owner decision 2026-12-18]**

### 5.6 Requirements and AI analysis

Accept plain-language requirements and link them to discovered pages/endpoints. The local model analyzes evidence, identifies logical modules (for example Authentication, User Management, Product Catalog, Shopping Cart, Checkout, Orders, Payments, Profile Management), their relationships and dependencies, likely test areas, priorities and missing scenarios, and generates structured recommendations. All generated items are marked AI-generated until a developer approves them.

### 5.7 Test case management

Create, edit, categorize, prioritize, review, approve, reject, archive and search test cases (manual and AI-generated). Each case has ID, title, description, module, category/type, priority, preconditions, input data/test-data references, steps, expected result, assertions, target page/endpoint and status. Support the categories in §9.1. Only `APPROVED` cases can execute. **[Owner decision 2026-12-18]**

### 5.8 Test-run configuration

Choose all discovered modules, selected modules, selected test cases or custom instructions. Select testing categories, target environment, browser configuration, API execution settings, execution limits/duration and approved scope. For performance runs, also configure virtual users, concurrency, ramp-up, duration, requests per user, interaction sequence, think time and thresholds (§4.4a). Display inferred dependencies before execution. Confirm risky operations and require sandbox payment/test accounts for checkout flows.

### 5.9 Test execution orchestration

Queue long-running jobs using BullMQ/Redis. Playwright runs browser scenarios (page accessibility, navigation, form submissions, interactions, authentication flows, workflows) and captures screenshots and traces. Newman runs approved Postman collections locally in an isolated worker. A controlled API runner executes generated safe API assertions. k6 runs performance sessions in a separate resource-limited worker (§5.16). Worker state is persisted, retry behavior is bounded and runs can be cancelled.

### 5.10 Results, evidence and failure analysis

Persist passed/failed/blocked/skipped/inconclusive status, timing, error messages, sanitized API request/response information, HTTP status codes, sanitized logs and relevant performance measurements. Screenshots, traces and logs are stored as `EvidenceArtifact` records. Show screenshots and Playwright traces for browser failures. AI reports the observed problem, affected component, relevant evidence, possible causes and potential severity; it must not declare a root cause unless the evidence proves it, and it never replaces the underlying execution result. **[Owner decision 2026-12-18]**

### 5.11 Reports and history

Show a dashboard and project reports: run summaries, total cases, passed/failed/blocked/skipped counts, API endpoint health, functional results, performance metrics (average and percentile latency, failure rates, throughput, concurrency), identified bottlenecks, potential risk areas, per-module status, execution duration and previous runs. Export a simple report (HTML/CSV/PDF can be later phases). Maintain history so the developer can compare runs and see whether quality and performance are improving or getting worse. **[Owner decision 2026-12-18]**

### 5.12 Audit trail

Record successful create/update/delete actions for selected workflows: actor, action, entity type, entity ID, timestamp and safe metadata. Unauthorized requests must not create a success audit entry. Never log passwords, bearer tokens, API keys or raw secret headers.

### 5.13 Administration

Protected admin screens for user management and account status, audit-log review, project and system activity, testing-infrastructure status (queues/workers) and administrative summaries **[Owner decision 2026-12-18]**. This module exists partly to satisfy the two-role and audit-review requirements. Keep administrative capabilities small for the MVP; exact admin actions remain open (§20 item 17).

### 5.14 Localhost agent (later phase)

A local Node.js CLI/agent connects outbound to the portal, receives an approved run job and runs Playwright against localhost from the developer's machine. A cloud server cannot reach a developer's localhost directly. The agent must have explicit project/host allowlists and bounded permissions. It supports development servers, internal applications and private test environments.

### 5.15 API testing and validation engine [Owner decision 2026-12-18]

A central component that checks whether APIs work correctly and match their expected contract. It runs through Newman (approved collections) and the controlled HTTP runner (structured, allowlisted scenarios). Coverage:

- **Endpoint availability:** the endpoint responds, the method is supported, routes are reachable.
- **HTTP response validation:** status codes, headers, content types, response time, error responses.
- **Request validation:** required parameters, missing fields, invalid types/payloads, authentication and authorization.
- **Response validation:** structure, required fields, data types, schema conformity, expected values and business rules.
- **Functional API testing:** CRUD, creation/retrieval, updates/deletion, relationships between resources, multi-step workflows.
- **Negative and edge cases:** invalid requests, missing authentication, unauthorized operations, invalid identifiers, unexpected inputs, boundary conditions, error handling.

Each endpoint gets its own results: assertions passed/failed, observed responses (sanitized), duration and failure evidence. Requests that change data run only within approved scope against approved environments.

### 5.16 Performance, load and capacity testing [Owner decision 2026-12-18]

Runs with k6 in an isolated, resource-limited worker against authorized, verified targets only (§15.4).

- **Test types:** Load (expected traffic), Stress (beyond expected traffic, to find degradation and breaking points), Spike (sudden increases/decreases), Soak (sustained load, to find gradual degradation or leaks), Capacity (the highest tested load meeting defined thresholds).
- **Configuration:** virtual users, concurrency limit, ramp-up, duration, requests per user, interaction sequence, think time and acceptance thresholds. All are bounded by server-enforced caps (§20 item 27).
- **Metrics:** total and active virtual users, requests per second, total/successful/failed requests, HTTP error rates, average/median/p90/p95/p99 response times, throughput, timeouts, per-endpoint latency and degradation as load increases. Infrastructure metrics (CPU, memory, database, network, queues) only when the user supplies a monitoring source (later).
- **Bottleneck identification:** the affected endpoint or workflow, the traffic level at which degradation or failure began, error patterns and supporting evidence. Likely explanations are offered only where evidence supports them and are labeled as hypotheses.
- **Capacity estimation:** report the highest tested load meeting the configured thresholds, where degradation began and the limitations of the test environment. Never claim a universal production maximum.
- **Script safety:** k6 scripts are JavaScript. VerityQA generates them from a fixed, reviewed template using validated configuration. Model-generated or user-supplied k6 script code is never executed.
- **Simulated vs real traffic:** simulated traffic comes from k6 virtual users. Real-visitor analytics require a connected analytics source and are a later enhancement.

---

## 6. Technology stack and responsibilities

| Layer | Technology | Responsibility |
| --- | --- | --- |
| Frontend | React.js, React Router, TypeScript, HTML5, CSS3, Context API, custom hooks | Responsive screens, forms, navigation, loading/error/success states and shared auth state. Bootstrap is not required. **[Owner decision 2026-12-18]** |
| Backend | Node.js + NestJS | Feature modules, controllers, services, guards, DTOs, validation, REST responses and orchestration. |
| ORM / database | TypeORM + PostgreSQL | Entities, relations, repositories, migrations, constraints and transactions. |
| AI runtime | Ollama + Qwen3.5 4B | Local inference for recommendations, structured scenario generation and evidence-based failure summaries; no paid model API in the product runtime. |
| Discovery | Crawlee + Playwright | Authorized website crawling and browser inspection. |
| API parsing | Postman Collection SDK, OpenAPI parser | Parse collections and OpenAPI (JSON/YAML) into the API inventory. |
| API execution | Newman, controlled HTTP runner | Run approved imported Postman collections and structured, allowlisted API scenarios. |
| Performance testing | k6 | Load, stress, spike, soak and capacity tests in an isolated worker using template-generated scripts. **[Owner decision 2026-12-18]** |
| Accessibility testing | axe-core | Accessibility checks on pages as a selectable test type. |
| Jobs | BullMQ + Redis | Queue and retry longer-running discovery, AI, testing and performance tasks. |
| Quality | Jest/Supertest, Postman | Unit/integration tests and API acceptance tests for VerityQA itself. |
| Local testing extension | Node.js CLI agent | Later: run approved tests against localhost from the developer's machine. |
| Delivery | Git, GitHub, GitHub Actions, Docker Compose | Team collaboration, CI workflow and reproducible local deployment. |

### 6.1 NestJS design rules

- **Controller:** receives the HTTP request, applies guards/pipes and returns a response. Keep business logic out of controllers.
- **Service:** contains use cases and orchestration (for example create project, import collection, approve tests, start a run).
- **DTO:** validates incoming request data with `class-validator` and NestJS `ValidationPipe`.
- **Entity:** TypeORM mapping for a PostgreSQL table and its relations.
- **Repository:** injected TypeORM repository used by services for persistence.
- **Guard:** checks JWT identity and role/ownership permissions.
- **Migration:** versioned schema changes. Do not rely on `synchronize=true` in production or final deployment.

---

## 7. Free and open-source resource strategy

The project can avoid paid AI inference and paid browser/API testing services by running the main toolchain locally or on a server controlled by the team. "Free/open source" does not mean unlimited compute: the team still needs a machine, storage, electricity, internet access for initial downloads and optionally hosting. Cloud free tiers are not guaranteed and may change; the reliable no-cost demo path is a reproducible local Docker-based deployment if the instructor approves it.

| Capability | Selected resource | How VerityQA uses it | Cost / licensing note |
| --- | --- | --- | --- |
| Local LLM runtime | Ollama | Serves the local model through an HTTP API called by NestJS. Local inference does not require a paid cloud model API key. | Free local runtime; compute is provided by the team. |
| Open-weight model | Qwen3.5 4B (Ollama tag `qwen3.5:4b`) | Primary in-product model for requirement interpretation, test-area recommendations, structured test-case generation and evidence-based failure summaries. Served locally by Ollama; Qwen3.5-4B is also multimodal, but MVP discovery relies on DOM and API evidence first. | Qwen3.5-4B model card lists Apache-2.0. Ollama registry lists the 4B package at about 3.3–4.0 GB. No per-request token fee when self-hosted; RAM/VRAM, disk, electricity and inference time remain resource costs. |
| Website crawler | Crawlee | Queue and crawl permitted same-origin URLs; use `PlaywrightCrawler` for dynamic sites. | Open-source; repository states Apache-2.0. Runs on own infrastructure. |
| Browser automation | Playwright | Inspect UI, run functional/negative cases, capture screenshots and traces. | Open-source framework; browsers execute locally or in a self-hosted worker. |
| Postman collection execution | Newman | Run approved Postman collections and their tests from a local worker/CI pipeline. | Open-source; Newman repository states Apache-2.0. |
| Postman parsing | Postman Collection SDK / JSON schema | Read collection folders, requests, variables and scripts before test execution. | Use the open collection format; validate supported schema versions. |
| API description | OpenAPI Specification | Import endpoint operations and request/response schemas from a user-provided OpenAPI file. | Open standard/specification, not a paid discovery API. |
| Accessibility scan | axe-core | Run automated accessibility rules on discovered pages as a selectable test type. | Open-source MPL-2.0; preserve notices and comply with file-level license terms. |
| Load/performance testing | k6 (Grafana k6 OSS) | Run template-generated load, stress, spike, soak and capacity scripts in an isolated worker; export aggregated metrics as JSON. **[Owner decision 2026-12-18]** | Open-source, AGPL-3.0; run as a separate, unmodified executable/container. Self-hosted only; k6 Cloud (paid) is not used. Verify the license and version when pinning. |
| Background jobs | BullMQ + Redis Open Source | Queue crawling, AI generation and test execution outside API request/response cycles. | BullMQ is MIT; Redis can be self-hosted. |
| Primary database | PostgreSQL + TypeORM | Persist users, projects, discoveries, test cases, runs, results and audit entries. | Open-source database and ORM; follows assignment. |

### 7.1 Is there a free open-source AI discovery engine?

There is no single drop-in open-source product that reliably performs the full VerityQA workflow from an arbitrary URL to a complete business-aware test suite. The practical solution is to build discovery orchestration using Crawlee + Playwright, combine the extracted evidence with API specifications, and ask a locally hosted model through Ollama to propose test coverage.

The AI model does not crawl by itself. Crawlee and Playwright discover pages and UI evidence. The Postman/OpenAPI parsers discover API operations. The local LLM interprets this structured evidence and the developer's requirements to suggest scenarios. This separation makes the system easier to test, cheaper to run and more explainable.

### 7.2 What is truly free and what still has a cost?

- No per-request AI fee when Ollama runs a model locally. Model downloads consume disk space and internet bandwidth; inference consumes RAM/VRAM/CPU and electricity.
- Crawlee, Playwright, Newman, axe-core, k6, BullMQ, PostgreSQL and TypeORM can be run by the team without purchasing a hosted testing subscription.
- Load generation uses the team's own CPU, memory and network. A laptop-hosted k6 worker can only produce a modest load; results must state the load generator's limits.
- A paid hosted LLM or hosted browser grid is not required for the MVP.
- Public deployment, managed Redis, managed PostgreSQL, custom domains and cloud storage may have charges. Prefer a local demonstration or a verified free tier only if the provider's current terms allow it.
- Never make the application depend on a free external inference endpoint with an uncertain quota. Local Ollama keeps the core AI path under the team's control.

### 7.3 Model limitations and fallback behavior

Qwen3.5 4B is the selected starting model, not a guarantee of expert-level QA reasoning. The Ollama registry currently lists `qwen3.5:4b` at approximately 3.3–4.0 GB and the model card lists Apache-2.0.

- The advertised maximum context is not the recommended laptop configuration: begin with an 8K-token working context, low concurrency and compact evidence bundles; increase only after measuring memory and latency.
- On machines with limited VRAM, Ollama may need CPU/RAM offload, and browser workers should not be run at unlimited concurrency.
- The model may produce incomplete, duplicate or invalid scenarios.
- The backend validates every response against a JSON schema, deduplicates cases, confirms that referenced page/endpoint evidence exists and shows uncertainty.
- If the model is unavailable, manual test-case creation and deterministic templates remain available.

### 7.4 Selected in-product AI model: Qwen3.5 4B through Ollama

- The selected model for the running VerityQA application is Qwen3.5-4B, loaded locally through Ollama with the model tag `qwen3.5:4b`.
- It is an Apache-2.0 open-weight model with an Ollama package listed at approximately 3.3–4.0 GB, which is substantially more realistic for a student workstation than very large mixture-of-experts models.
- The platform sends requests to the local Ollama HTTP service, normally `http://localhost:11434/api/chat`.
- The application does not require an OpenAI, Anthropic, Google or DeepSeek API key for its core AI workflow.
- The model receives compact, structured evidence gathered by VerityQA: page paths, page titles, form and control metadata, visible labels, API methods and paths, declared request/response schemas, developer requirements and existing test cases.
- It returns structured recommendations and test scenarios. Ollama structured-output/JSON-schema support can constrain the response shape, but NestJS must still validate the result independently before it is saved or approved.
- Qwen3.5-4B is listed as accepting text and image input. The MVP treats DOM/accessibility metadata and API specifications as the primary evidence because they are more deterministic and easier to validate. Screenshot/image interpretation is an optional supporting signal, not a required dependency for the first release.
- Recommended initial operating profile: use `qwen3.5:4b`; keep the working context around 8K tokens initially; send only relevant evidence for selected modules; cap generated output; limit simultaneous LLM jobs; record model tag/configuration with each AI planning operation.
- The Ollama registry advertises a much larger maximum context, but the platform must not assume that maximum is practical on a laptop GPU. Benchmark on the actual development machine before increasing context or parallelism.
- Installation/local API reference: install Ollama, pull the `qwen3.5:4b` model tag, confirm the local Ollama service is running, and configure the NestJS AI provider with a configurable base URL and model name. Keep these values in environment configuration; do not hard-code a developer machine path or expose the Ollama port publicly.

### 7.5 Difference between the platform model and development-time coding assistants

**[Owner decision 2026-12-18]:** Claude Opus 5.5 (through Claude Code) is the coding assistant currently used to develop VerityQA. Like DeepSeek V4.1 Flash below, it is a development tool only. VerityQA must not call it, depend on it or require an Anthropic API key at runtime. The original DOCX text about the OpenCode model follows for traceability.

- DeepSeek V4.1 Flash is the coding model selected in OpenCode for development assistance. It is **not** the AI model embedded in VerityQA.
- OpenCode is a developer tool used while writing and changing source code; VerityQA is the application being built and has its own runtime AI provider.
- The NestJS application must not depend on OpenCode, Big Pickle, a DeepSeek endpoint, an OpenCode API key or the developer's coding-agent session.
- DeepSeek's official announcement describes V4.1 Flash as a 552-billion-parameter model with 8 billion active parameters for input and 16 billion for output; its model repository lists an MIT license. Open weights and a permissive license do not make the model small or practical to self-host on an ordinary laptop. Its full deployment footprint is not appropriate for this student project's local runtime.
- The practical separation is: DeepSeek V4.1 Flash may help the developer build the code through OpenCode; Qwen3.5 4B through Ollama powers the application's AI features.

### 7.6 Cost and availability boundary

"Free" means no paid per-token inference API is required when the model is run locally. The team still supplies the computer, RAM/VRAM, disk space, electricity and internet bandwidth needed to download dependencies and model weights. A publicly deployed portal cannot automatically access a developer's private Ollama service; for a shared hosted demonstration, inference must run on a machine the team controls and is securely reachable by the backend, or the demo should run locally using Docker Compose. No uncertain free-tier hosted model endpoint is a dependency of the product.

---

## 8. AI discovery and test-planning design

### 8.1 Website discovery pipeline

| Stage | Implementation | Output |
| --- | --- | --- |
| 1. Target validation | Validate scheme/host; resolve DNS; block private, loopback, link-local and metadata IP ranges for remote crawling; verify explicit authorization. | Approved target scope and crawl configuration. |
| 2. URL seeding | Use submitted homepage, optional `sitemap.xml`, and user-supplied paths. | Initial crawl queue. |
| 3. Page crawling | Crawlee with `PlaywrightCrawler` for JavaScript-rendered pages; same-origin links only by default; page/time/depth caps. | Visited URL list and HTML/browser evidence. |
| 4. UI extraction | Playwright DOM/accessibility inspection: headings, links, buttons, inputs, forms, labels and navigation. | Page inventory and interactive-element inventory. |
| 5. Grouping | Normalize paths and group pages into likely modules such as Authentication, Catalog, Cart, Checkout and Account. | Candidate application modules. |
| 4a. Network observation | Passively record browser-generated network requests during page load (method, path, status, content type; secrets redacted). **[Owner decision 2026-12-18]** | Candidate API endpoints merged with the imported inventory. |
| 6. AI interpretation | Send compact page metadata and developer requirements to Ollama/Qwen. | Testing recommendations with reasons and confidence. |
| 7. Human review | Developer confirms, rejects or edits modules and scenarios. | Approved discovery inventory and test plan. |

### 8.2 Discovery limitations

- A crawler only sees pages it can reach. Client-side routes, content behind login, role-specific screens and dynamically generated paths may be missed.
- The system cannot infer all domain rules from visual controls. Developers must supply business requirements, test accounts and expected behavior.
- Discovery should not submit forms, place orders, send messages or perform destructive actions automatically. Such actions belong in an approved test run with safe test data.
- A discovered "Checkout" button is evidence of a possible workflow, not proof that payments, inventory or order rules work correctly.
- For protected journeys, the MVP should accept a dedicated test account or a developer-supplied authenticated storage state; never request production credentials unnecessarily.

### 8.3 API discovery pipeline

The developer uploads a Postman collection JSON file and/or an OpenAPI document (JSON or YAML). Endpoints observed passively during website discovery are added as candidates. The parser extracts HTTP method, path, operation name, parameters, headers, auth scheme, request-body schema, example responses and declared status codes. During import, the platform stores endpoint metadata but does not automatically invoke each API. Actual execution happens only after approval and within the selected environment.

### 8.4 AI output contract

The model should return JSON, not free-form executable code. A test scenario should contain: title, module, type, priority, preconditions, steps, expected result, target page or endpoint, test-data description and source evidence IDs. The backend validates the JSON and rejects unsupported actions.

```json
{
  "title": "Cart quantity update recalculates subtotal",
  "module": "shopping_cart",
  "type": "functional",
  "priority": "high",
  "preconditions": ["User is signed in", "Product is in stock"],
  "steps": [
    {"action": "navigate", "target": "/products"},
    {"action": "click", "target": {"role": "button", "name": "Add to cart"}},
    {"action": "navigate", "target": "/cart"},
    {"action": "fill", "target": {"label": "Quantity"}, "value": "2"}
  ],
  "expectedResult": "Quantity is 2 and subtotal is recalculated",
  "evidence": ["page_12", "api_endpoint_7"]
}
```

The execution engine maps this small allowlisted action language to Playwright operations. It must not evaluate arbitrary JavaScript generated by the model, call unrestricted shell commands or access files outside the runner workspace.

### 8.5 AI discovery agent: inputs, outputs and boundaries

The phrase "AI discovery agent" describes a coordinated workflow, not one model that independently browses the public internet. VerityQA has three cooperating layers:

1. Deterministic discovery tools collect evidence.
2. The local Qwen3.5 4B model interprets that evidence and recommends test coverage.
3. The NestJS backend validates, stores and routes approved work to test runners.

Crawlee is the crawler; Playwright provides browser inspection and interaction; Postman Collection/OpenAPI parsers describe APIs; the local LLM reasons over extracted evidence.

**Discovery inputs:**

- An authorized website base URL, optional sitemap URL and optional developer-supplied routes.
- Optional test account details or a developer-supplied authenticated browser storage state for protected pages. Credentials are handled as secrets and are never included in AI prompts or logs.
- Optional Postman Collection JSON and/or OpenAPI document.
- Developer-authored requirements, selected modules, test types and custom natural-language test instructions.
- Existing approved test cases and prior run summaries, with secrets and unnecessary personal data removed.

**Discovery outputs:**

- A page inventory containing canonical URL, path, title, page type, discovery status and timestamp.
- A UI inventory containing visible navigation links, buttons, inputs, labels, forms and accessible roles/names where available.
- An API inventory containing method, path, operation summary, declared parameters, request schema, response examples and authentication metadata.
- Candidate modules such as Authentication, Catalog, Shopping Cart, Checkout, Profile and Admin, each linked to the evidence supporting the classification.
- Testing recommendations and candidate scenarios with priority, rationale, confidence/uncertainty and source evidence IDs.

**Discovery-agent operating rules:**

- A supplied domain is the crawl target. VerityQA is not a general web search engine and does not search the entire internet for arbitrary websites. It discovers pages and APIs inside the target scope the developer is authorized to test.
- Crawling and page inspection are read-only during discovery. Discovery must not submit registration/login forms, place orders, charge payment methods, send messages, delete records or otherwise trigger business mutations.
- Same-origin navigation is the default. External links may be recorded as outbound links but are not crawled unless separately approved and allowlisted.
- Protected pages are reported as inaccessible or not discovered unless a dedicated test account or authenticated browser state is provided. The model must not claim that hidden pages have been inspected.
- AI recommendations must reference evidence IDs that exist in the project inventory. If a feature or expected behavior is not supported by evidence or user requirements, the recommendation must be marked as an assumption or a question for the developer.
- The model returns JSON conforming to the project schema. It never returns executable shell commands or unrestricted JavaScript. The backend validates the schema, checks all referenced evidence IDs, rejects unsupported actions and stores the AI output as a draft.
- Only a developer-approved test plan can be executed. The approved runner maps allowlisted actions to Playwright or controlled HTTP assertions. Model output is never executed directly.

---

## 9. Test configuration and execution workflow

### 9.1 Configuration fields

| Field | Choices / behavior |
| --- | --- |
| Scope | Entire discovered application; selected modules; or custom natural-language requirements. |
| Modules | Discovered modules (Authentication, Search, Shopping Cart, Checkout, Profile, Admin, etc.). Inferred dependencies are suggested and require approval. |
| Test types **[Owner decision 2026-12-18]** | Functional; API; Negative; Edge Case; Integration; Regression; Browser/UI; Accessibility; Performance types: Load, Stress, Spike, Soak, Capacity. Visual Regression remains later. |
| Environment | Registered authorized environment such as development, staging or testing. Production testing is disabled by default. |
| Runner | Playwright for browser flows; Newman or controlled HTTP runner for APIs; axe-core for accessibility; k6 for performance types. |
| Performance settings | Virtual users, concurrency limit, ramp-up, duration, requests per user, interaction sequence, think time, thresholds (for example p95 latency and error rate). All are capped by the server. |
| Browser | Chromium in MVP; Firefox/WebKit can follow. |
| Execution policy | Sequential by default; bounded retries; timeout per test; concurrency limits; stop/cancel controls. |

### 9.2 Example test scenarios

These are proposed examples. Exact selectors, expected messages, endpoint paths, authentication behavior and checkout rules must be confirmed from the connected application or supplied requirements before a test is approved.

| ID | Module | Scenario | Type | Expected result |
| --- | --- | --- | --- | --- |
| AUTH-01 | Authentication | Login with valid test account | Functional | User is authenticated and reaches permitted landing page. |
| AUTH-02 | Authentication | Login with incorrect password | Negative | Authentication is rejected with safe error feedback. |
| AUTH-03 | Authentication | Submit empty login form | Edge | Required-field validation appears; no authenticated session is created. |
| CART-01 | Shopping Cart | Add an in-stock product | Functional | Correct product appears and cart count/total update. |
| CART-02 | Shopping Cart | Update quantity from 1 to 2 | Functional | Quantity and subtotal recalculate correctly. |
| CART-03 | Shopping Cart | Remove a product | Functional | Product is removed and cart state updates. |
| CART-04 | Shopping Cart | Set quantity to zero, negative or non-numeric | Negative/Edge | Invalid quantity is rejected or handled according to defined business rules. |
| CART-05 | Shopping Cart | Add unavailable/out-of-stock product | Negative | Operation is rejected or clearly marked unavailable. |
| CHECK-01 | Checkout | Open checkout with valid cart and test user | Functional | Checkout page loads with expected items and totals. |
| CHECK-02 | Checkout | Attempt checkout with empty cart | Negative | Checkout is prevented with understandable feedback. |
| CHECK-03 | Checkout | Submit invalid/missing required address | Negative/Edge | Validation blocks order submission. |
| CHECK-04 | Checkout | Complete checkout using sandbox payment | Functional | Test order is created once and confirmation is displayed. |

### 9.3 Execution lifecycle statuses

| Status | Meaning |
| --- | --- |
| `DRAFT` | Run configuration is being edited. |
| `QUEUED` | Validated run is waiting in BullMQ. |
| `DISCOVERING` / `PREPARING` | Runner loads approved cases and target configuration. |
| `RUNNING` | Playwright/Newman is executing tests. |
| `PASSED` / `FAILED` | Run completed with result summary. |
| `PARTIAL` | Some tests passed while others failed, were blocked or skipped. |
| `CANCELLED` | Developer or administrator stopped the run (`POST /api/test-runs/:id/cancel`). |
| `ERROR` | Infrastructure or runner failure prevented reliable completion. |

**Per-test result statuses [Owner decision 2026-12-18]:**

| Status | Meaning |
| --- | --- |
| `PASSED` | All assertions held. |
| `FAILED` | At least one assertion failed with evidence. |
| `BLOCKED` | A precondition or dependency prevented execution (for example login failed before checkout). |
| `SKIPPED` | Not executed by configuration or cancellation. |
| `INCONCLUSIVE` | Executed, but the evidence cannot establish pass or fail (for example a flaky or ambiguous outcome). Exact criteria are open (§20 item 34). |

### 9.4 Conversation-style end-to-end walkthrough (text only)

This is an illustrative product workflow, not a scripted promise that every website exposes the same pages or behavior. Exact selectors, expected messages and business rules are based on discovered evidence or clearly marked as needing confirmation.

1. Developer asks VerityQA to create a project named "ShopLite QA" for the ShopLite application. VerityQA creates the project and asks for an authorized website URL and environment.
2. Developer supplies a staging URL. VerityQA validates the URL and host, asks the developer to confirm ownership/authorization, and stores a restricted host scope. It notes that localhost requires the later local-agent workflow.
3. Developer starts website discovery. VerityQA queues a background job and explains that it will crawl permitted same-origin pages and inspect visible structure without submitting forms, creating orders or performing destructive actions.
4. VerityQA reports candidate areas such as Authentication, Product Catalog, Shopping Cart and Checkout, shows the page inventory, and separately lists inaccessible or uncertain routes.
5. Developer imports a Postman collection and OpenAPI file. VerityQA parses endpoint definitions and request/response metadata, states that importing does not call endpoints, and notes that collection scripts are reviewed and only executed later in a bounded worker after approval.
6. Developer requests testing of Authentication and Checkout with Functional and Negative/Edge Cases, plus cart add/update/remove behavior. VerityQA identifies that the custom requirement implies Shopping Cart and asks for approval to expand the scope.
7. Developer approves the expanded scope. VerityQA describes intended scenarios (valid/invalid login, cart operations, invalid quantities, unavailable products, valid/empty-cart checkout, required-field validation) and marks uncertain selectors/messages/business rules as needing confirmation.
8. Developer reviews and approves the generated cases, then requests a staging run with a test account and sandbox payment credentials. VerityQA validates and queues the run; Playwright runs approved browser scenarios and Newman or the controlled API runner runs approved API tests; results, timing, screenshots, traces and sanitized logs are saved.
9. VerityQA reports passed/failed/blocked/skipped/inconclusive cases, separates observed errors from AI probable explanations, links evidence and allows rerunning failed cases after fixes.
10. **[Owner decision 2026-12-18]** On a verified staging environment, the developer runs a bounded load test that ramps virtual users in steps. VerityQA reports request rates, latency percentiles, error rates and per-endpoint latency, the highest tested load that met the thresholds, and which endpoint degraded first. It notes the limits of the test environment and makes no universal capacity claim.

---

## 10. System architecture and technical design

### 10.1 Logical architecture

```text
React frontend (React Router, Context API, reusable components)
                    |
                    | HTTPS / REST JSON
                    v
NestJS API (controllers -> services -> TypeORM repositories)
  |  Auth / Projects / Connections / Discovery / AI / TestCases / Runs / Reports / Audit
  |
  +---- PostgreSQL (persistent application data)
  |
  +---- BullMQ + Redis (asynchronous jobs)
  |         |
  |         +---- Discovery worker: Crawlee + Playwright
  |         +---- Browser test worker: Playwright
  |         +---- API test worker: Newman / safe API runner
  |         +---- Performance worker: k6 (isolated, resource-limited)
  |         +---- AI worker: Ollama local HTTP API
  |
  +---- Artifact storage (local folder for MVP; external object storage later)
```

### 10.2 Architecture requirements

- React frontend with React Router and Context API; responsive screens and reusable components.
- NestJS backend organized into feature modules, controllers, services, DTOs, guards and TypeORM repositories.
- PostgreSQL persisted through TypeORM entities, relations and migrations.
- Asynchronous discovery, AI planning and execution via BullMQ/Redis workers.
- Playwright for browser inspection/execution; Newman for approved Postman collections; a controlled HTTP runner for supported generated API assertions; k6 for performance sessions in a separate worker. **[Owner decision 2026-12-18]**
- Conceptual layers: frontend, backend, database, AI, automation, background processing, and evidence and reporting.
- Ollama local HTTP API for runtime AI; configurable base URL and model name.
- Artifact storage as a local folder for the MVP, with external object storage considered later.

---

## 11. PostgreSQL / TypeORM data model

The schema below is a logical starting point. The final ERD and TypeORM entities should be refined before implementation. All IDs should use UUIDs (or a consistent integer strategy); timestamps should be stored consistently, preferably in UTC.

| Entity | Important fields | Relationships / purpose |
| --- | --- | --- |
| `User` | `id`, `name`, `email` (unique), `passwordHash`, `role`, `status`, `createdAt`, `updatedAt` | Owns projects; creates audit events; role is `ADMIN` or `DEVELOPER`. |
| `Project` | `id`, `name`, `description`, `ownerId`, `status`, `createdAt`, `updatedAt` | Belongs to `User`; parent for connections, pages, API operations, requirements, cases and runs. |
| `ApplicationConnection` | `id`, `projectId`, `name`, `kind`, `allowedHosts`, `status`, `authorizationConfirmedAt` | A connected website or API application. Base URLs live on its environments. **[Owner decision 2026-12-19]** |
| `Environment` **[Owner decision 2026-12-18]** | `id`, `projectId`, `connectionId`, `name`/`type` (development/staging/testing; production disabled by default), `baseUrl`, `configJson` (non-secret), `verificationStatus`, `verifiedAt`, `verificationToken`, `credentialsEncrypted`, `status` | Environment-specific target and configuration. Runs and performance tests target an environment. |
| `DiscoveryRun` **[Owner decision 2026-12-18]** | `id`, `projectId`, `environmentId`/`connectionId`, `status`, `limitsJson`, `startedAt`, `completedAt`, `errorSummary`, `createdById` | One website/API discovery session; parent of the pages and observed endpoints it found. |
| `DiscoveredPage` | `id`, `projectId`, `connectionId`, `discoveryRunId`, `url`, `path`, `title`, `pageType`, `elementsJson`, `discoveredAt` | Represents a discovered route/page and its extracted UI metadata. |
| `ApiEndpoint` | `id`, `projectId`, `connectionId`, `method`, `path`, `summary`, `authType`, `parametersJson`, `requestSchemaJson`, `responseExamplesJson`, `hasScripts`, `source` (postman/openapi/observed) | Normalized endpoint record from Postman/OpenAPI import or discovery observation. |
| `Requirement` | `id`, `projectId`, `description`, `source`, `status`, `createdById` | Developer-authored requirement or custom testing instruction. |
| `TestCase` | `id`, `projectId`, `requirementId`, `module`, `title`, `description`, `type`, `priority`, `preconditionsJson`, `inputDataJson`, `stepsJson`, `assertionsJson`, `expectedResult`, `targetPageId`/`targetEndpointId`, `status`, `generatedBy` | AI-generated or manual scenario; only `APPROVED` cases can execute. Statuses include draft, approved, rejected and archived (§20 item 8). |
| `TestRun` | `id`, `projectId`, `environmentId`, `scopeJson`, `testTypesJson`, `configJson`, `status`, `startedAt`, `completedAt`, `createdById` | One configured execution; stores selected cases, configuration snapshot and run state. |
| `TestResult` | `id`, `testRunId`, `testCaseId`, `status` (incl. `INCONCLUSIVE`), `durationMs`, `errorSummary`, `metricsJson`, `aiAnalysisJson` | One outcome per test case or API scenario in a run. |
| `PerformanceRun` **[Owner decision 2026-12-19]** | `id`, `projectId`, `connectionId`, `environmentId`, `baseUrl`, `type` (load/stress/spike/soak/capacity), `configJson`, `status`, `resultsJson`, `aiAnalysisJson`, `errorSummary`, `startedAt`, `completedAt`, `createdById` | One k6 run with its settings and measurements. |
| `EvidenceArtifact` **[Owner decision 2026-12-18]** | `id`, `testResultId`/`performanceRunId`, `kind` (screenshot/trace/log/har/metrics), `storagePath`, `contentType`, `sizeBytes`, `sha256`, `createdAt` | Reference to stored, sanitized evidence; files live in controlled artifact storage (§20 item 5). |
| `AuditLog` | `id`, `actorId`, `projectId`, `action`, `entityType`, `entityId`, `safeMetadataJson`, `createdAt` | Immutable-style record of successful important changes; excludes secrets. |

### 11.1 Core relationships

- `User` 1-to-many `Project` (owner relationship).
- `ApplicationConnection` 1-to-many `Environment`; `Project` 1-to-many `DiscoveryRun`; `DiscoveryRun` 1-to-many `DiscoveredPage` (and observed `ApiEndpoint` candidates). **[Owner decision 2026-12-18]**
- `TestRun` many-to-one `Environment`; `TestResult` 1-to-many `EvidenceArtifact`. **[Owner decision 2026-12-18]**
- `Environment` 1-to-many `PerformanceRun`; `PerformanceRun` 1-to-many `EvidenceArtifact`. Metrics are stored on the run (§20 item 28). **[Owner decision 2026-12-19]**
- `Project` 1-to-many `ApplicationConnection`, `DiscoveredPage`, `ApiEndpoint`, `Requirement`, `TestCase` and `TestRun`.
- `Requirement` 1-to-many `TestCase` (optional link where a test case is generated from a requirement).
- `TestRun` 1-to-many `TestResult`.
- `TestCase` 1-to-many `TestResult` across different runs.
- `User` 1-to-many `AuditLog` (actor); `Project` 1-to-many `AuditLog`.

### 11.2 TypeORM implementation notes

- Use `@Entity`, `@PrimaryGeneratedColumn("uuid")`, `@Column`, `@ManyToOne`, `@OneToMany` and appropriate `JoinColumn` declarations.
- Add database unique constraints for email and appropriate composite keys/uniqueness for imported endpoint identifiers where needed.
- Add indexes on `projectId`, `status`, `createdAt`, `testRunId` and common filter fields.
- Use JSONB for flexible discovery metadata and structured steps, but keep core searchable values in normal columns.
- Use transactions for workflows that create/update a primary record and its audit event together.
- Use migrations for schema versioning; seed only non-sensitive demo accounts and sample projects.
- Do not rely on `synchronize=true` in production or the final deployment.

---

## 12. REST API design

The API list below is a proposed design. It exceeds the assignment minimum of eight working endpoints across at least three business modules. Every endpoint must validate its DTO and return meaningful HTTP status codes.

| Module | Method and route | Purpose |
| --- | --- | --- |
| Auth | `POST /api/auth/register` | Create a `DEVELOPER` account. |
| Auth | `POST /api/auth/login` | Authenticate and issue token. |
| Auth | `POST /api/auth/logout` | Invalidate/revoke session where supported. |
| Users | `GET /api/users/me` | Return current profile. |
| Projects | `POST /api/projects` | Create project. |
| Projects | `GET /api/projects` | List accessible projects. |
| Projects | `GET /api/projects/:id` | Get project details. |
| Projects | `PATCH /api/projects/:id` | Update project. |
| Projects | `DELETE /api/projects/:id` | Archive project. |
| Projects | `DELETE /api/projects/:id/permanent` | Delete an archived project and its data. **[Owner decision 2026-12-27]** |
| Connections | `POST /api/projects/:id/connections` | Register website/API target. |
| Connections | `GET /api/projects/:id/connections` | List connections and environments. **[Owner decision 2026-12-18]** |
| Connections | `GET`, `PATCH`, `DELETE /api/projects/:id/connections/:connectionId` | View, edit or archive a connection. |
| Connections | `POST .../connections/:connectionId/environments`; `PATCH`, `DELETE .../environments/:environmentId` | Manage environments. |
| Connections | `PUT`, `DELETE .../environments/:environmentId/credentials` | Store or remove the encrypted test account. |
| Discovery | `POST /api/projects/:id/discovery-runs` | Queue website discovery. |
| Discovery | `GET /api/projects/:id/discovery-runs` | List discovery runs and their status. **[Owner decision 2026-12-18]** |
| Discovery | `GET /api/projects/:id/discovery-runs/:runId`, `POST …/:runId/cancel` | Follow or cancel one run. |
| Discovery | `GET /api/projects/:id/discovered-pages` | List discovered pages. |
| API Import | `POST /api/projects/:id/api-imports` | Upload/import Postman or OpenAPI file. |
| API Import | `GET /api/projects/:id/api-endpoints` | List extracted API operations; `GET .../api-endpoints/:endpointId` returns one with its details. |
| Requirements | `POST /api/projects/:id/requirements` | Create a requirement/custom instruction. |
| AI Planning | `POST /api/projects/:id/test-plan/generate` | Generate recommendations and candidate cases. |
| Test Cases | `GET /api/projects/:id/test-cases` | List/filter cases. |
| Test Cases | `PATCH /api/test-cases/:id` | Edit a test case. **[Owner decision 2026-12-18]** |
| Test Cases | `POST /api/test-cases/:id/approve` | Approve a case. Replaces the earlier `PATCH .../approve`. How rejection is expressed is open (§20 item 36). **[Owner decision 2026-12-18]** |
| Test Runs | `POST /api/projects/:id/test-runs` | Create and queue a test run. |
| Test Runs | `GET /api/test-runs/:id` | Get run status and summary. |
| Test Runs | `POST /api/test-runs/:id/cancel` | Cancel a queued or running run. **[Owner decision 2026-12-18]** |
| Test Results | `GET /api/test-runs/:id/results` | Get per-case results and evidence references. |
| Performance | `POST /api/projects/:id/performance-runs` | Validate and queue a bounded k6 performance run. **[Owner decision 2026-12-18]** |
| Performance | `GET /api/performance-runs/:id` | Get performance run status and configuration. **[Owner decision 2026-12-18]** |
| Performance | `GET /api/performance-runs/:id/results` | Get aggregated and per-endpoint metrics, thresholds and bottleneck findings. **[Owner decision 2026-12-18]** |
| Reports | `GET /api/projects/:id/reports/summary` | Return project testing and performance metrics. |
| Reports | `GET /api/projects/:id/reports/history` | Return historical run comparisons. **[Owner decision 2026-12-18]** |
| Reports | `GET /api/projects/:id/reports/tests.csv` | Download the newest result of every approved test. **[Owner decision 2026-12-19]** |
| Reports | `GET /api/test-runs/:id/results.csv` | Download the results of one test run. **[Owner decision 2026-12-19]** |
| Reports | `GET /api/performance-runs/:id/results.csv` | Download the results of one performance run. **[Owner decision 2026-12-19]** |
| Audit | `GET /api/admin/audit-logs` | Admin-only audit trail review. |
| Administration | `GET /api/admin/users` | List accounts. **[Owner decision 2026-12-20]** |
| Administration | `PATCH /api/admin/users/:id/status` | Disable or re-enable an account. **[Owner decision 2026-12-20]** |
| Administration | `POST /api/admin/users/disable` | Disable all accounts, or all with one role. **[Owner decision 2026-12-26]** |
| Administration | `DELETE /api/admin/users/:id` | Delete a disabled account with its projects. **[Owner decision 2026-12-26]** |
| Administration | `PATCH /api/admin/projects/:id/status` | Archive or restore a project. **[Owner decision 2026-12-26]** |
| Administration | `GET /api/admin/projects` | List projects with their owners. **[Owner decision 2026-12-20]** |
| Administration | `GET /api/admin/summary` | Count users, projects and runs. **[Owner decision 2026-12-20]** |
| Administration | `GET /api/admin/system` | Show the state of services, worker and queues. **[Owner decision 2026-12-20]** |

---

## 13. Frontend screens and React requirements

The semester brief requires at least five functional routes/screens and responsive behavior. The proposed UI includes more than five screens, while keeping each screen tied to a meaningful workflow.

| Screen / route | Primary content and actions |
| --- | --- |
The twelve screens below follow the 2026-12-18 definition **[Owner decision 2026-12-18]**.

| # | Screen / route | Primary content and actions |
| --- | --- | --- |
| 1 | Login and Registration | Controlled forms, client validation, success/error feedback. |
| 2 | Dashboard | Project summaries, testing activity, latest runs, failed tests and overall quality indicators. |
| 3 | Projects | Listing, search/filter, create, edit and archive/delete. |
| 4 | Project Details | Application connection, environments, discovery information and endpoint inventory. |
| 5 | Application Discovery | Discovered pages, forms, functionality, observed requests, crawl issues and API endpoints. |
| 6 | Requirements and Test Planning | Custom requirements, test scope, inferred modules and AI recommendations. |
| 7 | Test Case Management | Search/filter by module/type/priority/status; create, edit, review, approve, reject and archive. |
| 8 | Test Execution | Run configuration, execution progress, cancellation and run management. |
| 9 | Results and Evidence | Functional and API results, failures, screenshots, logs, traces and AI failure analysis. |
| 10 | Performance Analysis | Virtual users, throughput, response-time distributions, error rates, bottlenecks and tested capacity. |
| 11 | Reports and History | Project-level summaries and historical comparisons. |
| 12 | Administration | User management, account status, system activity and the protected audit log. |

### 13.1 Required React implementation details

- Use React functional components and React Router for route navigation.
- Use Context API for authentication/current-user state; avoid adding Redux unless state complexity later justifies it.
- Use reusable layout, data table, modal, form field, status badge, loading and error components.
- Create at least one custom hook (for example `useProjects` or `useTestRunStatus`).
- Use controlled forms and asynchronous API calls; show loading, empty, success and error states.
- Use accessible labels and responsive layouts for mobile and desktop.
- Do not use hard-coded data as the final source. Sample records are acceptable as database seed data for demo.

---

## 14. Repository and folder structure

The structure separates the React client from the NestJS server while keeping NestJS features organized into modules, controllers, services, DTOs and TypeORM entities/repositories.

```text
verityqa/
├── client/                         # React frontend
│   ├── public/
│   ├── src/
│   │   ├── app/                    # App.tsx, router.tsx, providers
│   │   ├── assets/
│   │   ├── components/
│   │   │   ├── common/             # Buttons, inputs, badges, loaders
│   │   │   ├── layout/             # Sidebar, header, page shell
│   │   │   └── tables/
│   │   ├── context/                # AuthContext
│   │   ├── hooks/                  # Custom React hooks
│   │   ├── lib/                    # API client, token handling
│   │   ├── features/
│   │   │   ├── auth/
│   │   │   ├── dashboard/
│   │   │   ├── projects/
│   │   │   ├── connections/
│   │   │   ├── discovery/
│   │   │   ├── api-imports/
│   │   │   ├── requirements/
│   │   │   ├── test-cases/
│   │   │   ├── test-runs/
│   │   │   ├── results/
│   │   │   ├── performance/
│   │   │   ├── reports/
│   │   │   └── admin/
│   │   └── types/
│   └── package.json
│
├── server/                         # NestJS backend
│   ├── src/
│   │   ├── main.ts
│   │   ├── app.module.ts
│   │   ├── common/                 # Guards, decorators, filters, pipes
│   │   ├── config/                 # Environment/config validation
│   │   ├── database/               # TypeORM config, migrations, seeds
│   │   ├── auth/                   # module, controller, service, DTOs, guards
│   │   ├── users/
│   │   ├── projects/
│   │   ├── connections/
│   │   ├── discovery/
│   │   ├── api-imports/
│   │   ├── requirements/
│   │   ├── ai-planning/
│   │   ├── test-cases/
│   │   ├── test-runs/
│   │   ├── execution/
│   │   ├── performance/            # k6 run configuration, template, metrics
│   │   ├── evidence/
│   │   ├── reports/
│   │   ├── audit-logs/
│   │   ├── admin/
│   │   └── jobs/                   # BullMQ queues/processors
│   ├── test/                       # e2e tests
│   └── package.json
│
├── local-agent/                    # Later: localhost runner CLI
├── postman/
│   └── VerityQA.postman_collection.json
├── docs/
│   ├── PRODUCT_DEFINITION.md
│   ├── PROJECT_SPEC.md
│   ├── IMPLEMENTATION_PLAN.md
│   ├── ERD.md
│   ├── architecture.md
│   └── API.md
├── .github/workflows/ci.yml
├── docker-compose.yml              # PostgreSQL, Redis, Ollama, app services
├── .env.example
├── .gitignore
└── README.md
```

Inside each NestJS feature folder, use a consistent pattern such as `feature.module.ts`, `feature.controller.ts`, `feature.service.ts`, `dto/`, `entities/` and optionally `repositories/` where a custom repository abstraction is useful. TypeORM repositories can also be injected directly into services; do not create unnecessary wrapper classes for every simple CRUD operation.

---

## 15. Security, privacy and execution isolation

### 15.1 Target authorization and SSRF prevention

- The user must confirm they own or are authorized to test the target application.
- Only approved hostnames and schemes are crawlable; reject unsupported protocols and malformed URLs.
- Remote workers must block loopback, private, link-local and cloud metadata addresses, including after DNS resolution and redirects.
- Re-check every redirect and resolved address to reduce DNS-rebinding and server-side request forgery risks.
- Restrict crawl depth, page count, request rate, response size, execution time and allowed file types.
- Do not crawl arbitrary external links by default; use same-origin policy and an explicit allowlist.

### 15.2 Test execution isolation

- Run browser/API test jobs in isolated, resource-limited workers or containers.
- Never execute arbitrary source code or unrestricted model-generated JavaScript in the NestJS API process.
- Use a small allowlisted test-step DSL and map actions to safe Playwright operations.
- Inspect imported Postman pre-request and test scripts before execution; run untrusted scripts only in an isolated worker with bounded network access.
- Use dedicated test accounts and sandbox payment providers; do not perform real purchases or destructive production writes.
- Limit concurrency and support cancellation/timeouts.

### 15.3 Credentials and audit data

- Hash passwords with bcrypt or another approved password-hashing algorithm.
- Keep JWT secrets, database passwords, encryption keys and provider credentials in environment variables or a secret store.
- Encrypt stored test credentials if credential storage is implemented; otherwise accept temporary environment variables/local agent credentials.
- Redact `Authorization` headers, cookies, passwords, API keys and tokens from logs, screenshots where feasible, observed network requests, evidence artifacts, performance outputs and audit metadata.
- Audit logs record the actor, action, affected record and time, not secrets.

### 15.4 Performance testing safety [Owner decision 2026-12-18]

High-volume traffic is not ordinary browsing. Without controls, a load-testing feature could be abused to flood websites the user does not own. Therefore:

- Performance runs target only environments whose ownership has been **verified**, not just confirmed by a checkbox. The owner proves control by serving a token file on the target (§20 item 26). **[Owner decision 2026-12-19]**
- Server-enforced caps apply to virtual users, request rate, duration and concurrent performance runs per user and platform-wide. Requests that exceed them are rejected before queueing (§20 item 27).
- Production environments are disabled by default and are never targeted silently. Enabling one requires an explicit, audited action.
- SSRF rules (§15.1) apply to every performance target and every request in the interaction sequence. Only hosts inside the verified scope may be called.
- k6 scripts are generated from a fixed template with validated parameters. Model-generated or user-supplied script code is never executed.
- The k6 worker runs isolated and resource-limited, supports cancellation and hard time limits, and stores only sanitized, aggregated metrics.
- Starting, cancelling and enabling production for performance runs are audited.

---

## 16. CS-301L compliance matrix and test plan

The matrix below maps the project proposal to the uploaded semester-project minimum requirements. The instructor may still approve or adjust the project scope.

| Assignment requirement | VerityQA implementation | Planned evidence |
| --- | --- | --- |
| React interface: 5+ functional screens; responsive | Login, dashboard, projects, discovery, test plan, test cases, run/report, admin audit screens. | Screenshots and live navigation on desktop/mobile. |
| React features: components, props, state, custom hook, Context/Redux | Reusable components, controlled forms, `useProjects`/`useTestRunStatus` hook, `AuthContext`. | Frontend source and demo. |
| REST API: 8+ endpoints across 3 business modules | Auth, Projects, Connections, Discovery, API Imports, Test Cases, Runs, Reports, Audit. | NestJS route list and Postman collection. |
| PostgreSQL: 4+ related entities, TypeORM relations | User, Project, Connection, DiscoveredPage, ApiEndpoint, Requirement, TestCase, TestRun, TestResult, AuditLog. | Entity files, migrations and ERD. |
| Authentication: login/logout, password hashing, protected APIs, two roles | JWT, bcrypt, `ADMIN` and `DEVELOPER` roles, guards and project ownership checks. | Login demo and role-based endpoint tests. |
| Validation: frontend/backend DTO validation | React form validation and NestJS DTOs with `ValidationPipe`. | Invalid DTO Postman tests. |
| CRUD for two core entities and multi-entity workflow | Project CRUD and TestCase CRUD; workflow: connect target -> discover -> generate cases -> approve -> run -> results. | Live workflow and database records. |
| Activity audit trail | Successful project/connection/test-case changes create audit events; admin can review. | Authorized/unauthorized mutation tests and audit page. |
| Product extension (not a CS-301L minimum) **[Owner decision 2026-12-18]** | Performance/load testing with k6 on a verified target. | Stored performance run with metrics and report. |
| Postman: at least 10 tests | Ten or more tests for CRUD, invalid DTO, auth, forbidden access and end-to-end workflow. | Exported collection and run report. |
| Git/GitHub and CI | Team contributions, Agile task board, GitHub Actions build + lint/test. | Repository, commits, board and CI run. |
| Deployment or approved demo | Deploy if a no-cost option is available; otherwise request approval for local Docker Compose demo. | Live URL or reproducible local run instructions. |

### 16.1 Minimum Postman test suite (10+)

| Test | Request / action | Expected behavior |
| --- | --- | --- |
| 1 | Register with valid data | 201 Created; user created with `DEVELOPER` role. |
| 2 | Register with duplicate email | 409 Conflict (or documented validation response); no duplicate user. |
| 3 | Login with valid credentials | 200 OK; token/session returned. |
| 4 | Access protected endpoint without token | 401 Unauthorized. |
| 5 | Access admin audit endpoint as `DEVELOPER` | 403 Forbidden. |
| 6 | Create project with valid authorized token | 201 Created; project linked to owner. |
| 7 | Create project with invalid DTO (missing name) | 400 Bad Request; no project created. |
| 8 | Update a project owned by another user | 403/404 according to disclosure policy; no data change. |
| 9 | Start discovery or import workflow with authorized data | 202 Accepted; job/run record queued. |
| 10 | Complete a test-plan/run workflow | Run and result records are persisted and retrievable. |
| 11 | Authorized project update | Operation succeeds and an audit record is created. |
| 12 | Unauthorized project update | Operation rejected; no data change and no success audit entry. |
| 13 | Admin reviews audit log | 200 OK for `ADMIN`; 403 for `DEVELOPER`. |

### 16.2 Required audit trail behavior

For the demo, choose one important workflow such as project management or test-case approval. On each successful create/update/delete, write an audit record in the same database transaction where practical. The audit review endpoint is `ADMIN`-only. If an operation fails authorization, validation or persistence, do not write a successful-change audit event.

---

## 17. Development roadmap, risks and acceptance criteria

### 17.1 Suggested development phases

| Phase | Deliverables | Exit criteria |
| --- | --- | --- |
| Phase 1 – Foundation | Repo setup, React routes/layout, NestJS modules, PostgreSQL/TypeORM, migrations, auth, two roles, project CRUD. | Login works; role guards work; project CRUD passes Postman tests; audit record created. |
| Phase 2 – Application inputs | Website connection, URL safety checks, Postman/OpenAPI upload and parsing. | Project stores a target; API endpoints are imported and listed. |
| Phase 3 – Discovery | Crawlee/Playwright crawler, page inventory, forms/controls extraction, discovery report. | A test website yields a page inventory with crawl limits and errors. |
| Phase 4 – AI planning | Ollama integration, evidence bundling, recommendation generation, requirement mapping, test-case review. | AI returns schema-valid scenarios; user can edit/approve them; manual fallback works. |
| Phase 5 – Execution | BullMQ jobs, Playwright execution, Newman API runs, result persistence and reports. | An approved test plan runs and produces saved pass/fail evidence. |
| Phase 5b – Performance **[Owner decision 2026-12-18]** | Target verification, capped k6 worker, template-generated scripts, metrics persistence, bottleneck/capacity report. | A bounded load test against a verified, team-controlled target stores metrics and a threshold-based report. |
| Phase 6 – Delivery | Postman 10+ tests, unit/e2e checks, GitHub Actions, README, ERD, screenshots and demo. | CI passes; project is reproducible and each team member can explain their contribution. |
| Later – Localhost agent | Node CLI/agent, authenticated job pickup and local Playwright execution. | A local app can be tested without exposing localhost publicly. |

### 17.2 Main risks and mitigations

| Risk | Mitigation |
| --- | --- |
| AI produces incorrect tests | Schema validation, evidence references, confidence labels, user approval, deterministic templates and manual fallback. |
| Crawl misses protected pages | Provide test accounts/storage state, sitemap/manual routes and clear "not discovered" warnings. |
| Remote crawler becomes SSRF proxy | Resolve/check IPs, block private ranges, enforce allowlist, re-check redirects/DNS and isolate worker. |
| Test causes destructive actions | Use staging/test environments, sandbox payment credentials, approval gates and restricted action DSL. |
| Local LLM runs slowly or uses too much memory | Start with `qwen3.5:4b` through Ollama, cap the working context (initially 8K tokens), limit concurrent inference, run AI jobs asynchronously, and retain manual/template fallback when model resources are unavailable. |
| Imported collection includes script code | Review scripts and execute only in an isolated bounded worker; redact secrets. |
| Free hosting limits change | Do not rely on a specific free tier; provide Docker Compose and instructor-approved local demo path. |
| Load testing abused against sites the user doesn't own **[Owner decision 2026-12-18]** | Verify target ownership, enforce server-side caps, keep production disabled by default, use SSRF checks, audit runs (§15.4). |
| Load generator is the bottleneck, not the target | Record the generator's limits with each run; state test-environment limits in reports; never claim universal capacity. |
| AI-generated or user-supplied k6 script code | Generate scripts only from a fixed template with validated parameters; never execute model or user script code. |
| Scope growth threatens the semester deadline | Sequence performance after functional execution; keep CS-301L minimums on the critical path. |

### 17.3 MVP acceptance criteria

- A user can register, log in and use a protected project dashboard.
- `ADMIN` and `DEVELOPER` permissions are enforced by NestJS guards.
- A developer can create and manage a project and register an authorized website target.
- The discovery worker can crawl a small same-origin website and save discovered pages and UI metadata.
- A developer can import a Postman collection and view its API requests/endpoints.
- A local Qwen model can generate a structured test plan from discovery evidence and user requirements, or the user can create cases manually when AI is unavailable.
- The developer can select modules and test types, see inferred dependencies and approve the final scope.
- At least one Playwright UI test and one API test execute successfully and produce stored results.
- A bounded k6 load test against a verified, team-controlled target produces stored metrics, threshold evaluation and a capacity/bottleneck summary. **[Owner decision 2026-12-18]**
- The dashboard displays run status, outcome and relevant evidence.
- A successful protected create/update/delete action produces an audit event; unauthorized actions do not create success audit entries.
- At least 10 Postman tests, GitHub Actions build and one quality check are demonstrated.
- README includes setup, `.env.example`, database migrations/seeds, run commands and demo account instructions.

### 17.4 Live viva demonstration sequence

- Login once as `DEVELOPER` and show the project dashboard.
- Create a project and connect an authorized test website.
- Run discovery and show pages/controls found.
- Import a Postman collection and show endpoint inventory.
- Enter a custom requirement and demonstrate the inferred Shopping Cart module recommendation.
- Generate, edit and approve a test case.
- Run a Playwright scenario and an API test; show saved results.
- Run a small k6 load test against the team's own demo target; show the Performance Analysis screen. **[Owner decision 2026-12-18]**
- Login as `ADMIN` and show audit logs; demonstrate that a `DEVELOPER` cannot access the admin endpoint.
- Show the Postman test run and GitHub Actions CI result.

---

## 18. References

The source document checked these official project documentation and repository references on 24 November 2026. Confirm exact versions, model tags and licenses again when pinning dependencies for implementation.

1. Ollama API documentation – local API base URL and local model use. https://github.com/ollama/ollama/blob/main/docs/api/introduction.mdx
2. Ollama Qwen3.5 model library – `qwen3.5:4b` package information, model capabilities and local usage. https://ollama.com/library/qwen3.5
3. Qwen/Qwen3.5-4B model card – official model files and Apache-2.0 license. https://huggingface.co/Qwen/Qwen3.5-4B
4. Crawlee GitHub – crawler capabilities, Playwright integration and Apache 2.0 license. https://github.com/apify/crawlee
5. Playwright documentation – browser automation and cross-browser test execution. https://playwright.dev/docs/intro
6. Newman GitHub – local Postman collection runner and Apache 2.0 license. https://github.com/postmanlabs/newman
7. Postman collection schema documentation. https://learning.postman.com/docs/use/use-collections/collections-schemas/
8. OpenAPI Specification 3.2.1 – standard description for HTTP APIs. https://spec.openapis.org/oas/latest.html
9. axe-core GitHub – accessibility testing engine and MPL-2.0 license. https://github.com/dequelabs/axe-core
10. BullMQ documentation – queues, workers, retries and scheduling. https://docs.bullmq.io/guide/introduction
11. BullMQ project/about – open-source MIT license. https://bullmq.io/about/
12. Ollama model registry: Qwen3.5 model sizes, modalities, context metadata and `qwen3.5:4b` package listing. https://ollama.com/library/qwen3.5
13. Qwen3.5-4B official Hugging Face model card and Apache-2.0 license. https://huggingface.co/Qwen/Qwen3.5-4B
14. Ollama API and structured outputs documentation – local chat API and JSON Schema-constrained output. https://github.com/ollama/ollama/blob/main/docs/api.md
15. DeepSeek official announcement: Introducing DeepSeek-V4.1-Flash (10 September 2026), including its reported architecture and parameter counts. https://deepseek.com/en/news/deepseek-v4-1-flash/
16. DeepSeek-V4.1-Flash Hugging Face model repository – model files and MIT license. https://huggingface.co/deepseek-ai/DeepSeek-V4.1-Flash
17. k6 GitHub repository – open-source load-testing tool (AGPL-3.0). Added 2026-12-18; verify version and license when pinning. https://github.com/grafana/k6
18. k6 documentation – test types, thresholds and result output. Added 2026-12-18. https://grafana.com/docs/k6/latest/

**Final implementation recommendation from the source document:** Build the deterministic discovery and test execution pipeline first. Use the local LLM to prioritize and generate test scenarios from real evidence, but require human approval before execution. Keep TypeORM and the prescribed NestJS module structure. This satisfies the assignment while leaving room for the more ambitious AI features.

---

## 19. Consolidated project definition and stable technical decisions

**Product definition:** VerityQA is a developer-focused, AI-assisted software testing, API validation, performance analysis and quality-assurance platform. A developer connects an authorized website and/or imports API descriptions, the platform discovers accessible pages and API operations, recommends what should be tested, generates reviewable test scenarios, executes approved browser, API and performance tests, and reports evidence-backed results and history.

**Stable architecture decisions:**

- **Frontend/backend:** React.js, React Router, reusable components, Context API, controlled forms and responsive screens; Node.js with NestJS modules, controllers, services, DTOs, guards and dependency injection.
- **Data/authentication:** PostgreSQL with TypeORM entities, relations, repositories and migrations; bcrypt password hashing, JWT-protected APIs and `ADMIN`/`DEVELOPER` roles enforced by NestJS guards. **Prisma is not selected.**
- **In-product AI:** Qwen3.5-4B served locally through Ollama. Core application inference does not require a paid hosted LLM API.
- **Discovery:** Crawlee and Playwright inspect only the authorized target scope; Postman Collection and OpenAPI imports are parsed as metadata before endpoint requests are executed. This is not a general internet search engine.
- **Execution/async work:** Playwright for browser tests, Newman for approved Postman collections, a controlled HTTP runner for supported generated API checks, k6 for performance/load tests against verified targets with template-generated scripts, and BullMQ/Redis for background discovery, planning, test and performance jobs. **[Owner decision 2026-12-18]**
- **Human control/local support:** AI-generated tests remain drafts until backend validation and developer approval. A local Node.js agent is a later enhancement because remote workers cannot directly reach a developer machine's localhost.
- **Academic delivery:** at least five functional React screens, eight REST endpoints across three business modules, four related database entities, two permission roles, DTO validation, an audit trail, at least ten Postman tests, GitHub Actions and deployment or an approved reproducible local demo.

**Explicit product boundaries:**

- VerityQA's MVP targets authorized web applications and HTTP APIs; it does not claim to test every software type. Crawlers cannot infer all business rules or inspect protected areas unless routes, test accounts or authenticated state are provided.
- Discovery is read-only. Business-changing actions run only during an approved test against a safe environment. The model proposes structured test cases; deterministic, validated runners execute only allowlisted actions.
- Qwen3.5-4B through Ollama is the application runtime model. Coding assistants (Claude Opus 5.5 currently; DeepSeek V4.1 Flash in OpenCode originally) are development-time tools only.
- Performance results describe only the tested conditions; VerityQA never claims a universal production capacity. The reliable no-cost demo path is local Docker Compose; public hosting/free tiers must be verified separately and are not assumed to remain free.

---

## 20. Ambiguities and open decisions

The source document does not fully specify the items below. They are recorded instead of guessed. Each must be decided and documented before the affected phase; no architectural substitution is permitted while resolving them.

| # | Ambiguity / missing detail | Impact | Needed before |
| --- | --- | --- | --- |
| 1 | Node.js version, npm vs pnpm/yarn, React build tool (Vite/CRA) and exact NestJS/React/TypeORM versions are not specified. | Tooling, lockfiles and CI configuration. | Foundation scaffold |
| 2 | JWT logout/revocation strategy is unspecified ("invalidate/revoke session where supported"); refresh tokens are not mentioned. **Resolved 2026-12-26:** no refresh tokens. Browsers keep the token in an `HttpOnly` cookie, which signing out deletes; it expires after `JWT_EXPIRES_IN`. Signing out also revokes that token on the server (security audit), as long as Redis remembers it. | Auth API behavior and test expectations. | Authentication module |
| 3 | Encryption method/key management for stored test-account credentials is unspecified; alternative is environment/local-agent secrets. **Resolved 2026-12-19:** encrypt in PostgreSQL with AES-256-GCM, using `CREDENTIALS_ENCRYPTION_KEY` from the environment. The API never returns stored credentials. | Security design and `.env.example` fields. | Connections module |
| 4 | Final ID strategy: UUID is preferred but "consistent integer strategy" is allowed. | Entities, migrations and API contracts. | Database foundation |
| 5 | Artifact storage path, retention policy, size limits and how evidence is served/authorized are unspecified. **Resolved 2026-12-19:** a private folder (`ARTIFACTS_DIR`), or since 2026-12-27 a private bucket for the online version, deleted after 30 days, served only by the API after an ownership check. Screenshots and logs are kept for every browser test, traces for tests that did not pass. | Execution and reports modules. | Execution module |
| 6 | Which workflow(s) must produce audit records for the demo: "project management or test-case approval" is an example, not a final choice. | Audit module and Postman tests. | Audit/Project module |
| 7 | Project `DELETE` behavior: the DOCX says "delete/archive" and the 2026-12-18 definition says "deletion". The current implementation archives (status `ARCHIVED`). Whether a hard delete is also required is unspecified. **Resolved 2026-12-27:** both. `DELETE` archives, and the owner can then delete an archived project for good with its data and evidence files; the audit log is kept. If an administrator archived it, a developer cannot delete it. | Project API and data retention. | Projects module (revisit) |
| 8 | Exact `TestCase` status values and `generatedBy` semantics. The 2026-12-18 definition requires approve, reject and archive, so at least `DRAFT`/`AI_GENERATED`, `APPROVED`, `REJECTED` and `ARCHIVED` are implied; transitions are unspecified. **Resolved 2026-12-19:** `DRAFT`, `APPROVED`, `REJECTED` and `ARCHIVED`. Editing an approved or rejected case returns it to `DRAFT`; `ARCHIVED` is final. `generatedBy` separately records the author: `AI`, `TEMPLATE` or `DEVELOPER`. | State transitions and authorization. | Test cases module |
| 9 | Standard API success/error envelope is not defined, although consistent error responses are required. | Frontend error handling and Postman assertions. | Foundation/API contract |
| 10 | Deployment target/free tier is not selected; only local Docker Compose or an approved demo is guaranteed. **Local demo built 2026-12-20:** PostgreSQL and Redis in Docker Compose, the rest with `npm run demo` (`docs/DEMO.md`). **2026-12-26:** `npm run deploy` runs everything in Docker behind a load balancer, on any computer with Docker; no hosting was chosen. **2026-12-27:** the owner chose free hosting without a bank card, with Neon and Backblaze B2, and the worker on a team member's computer. Render asks for a card even on its free plan, so the website and the API are on Vercel and the job queue on Aiven (`docs/DEPLOYMENT.md`). The instructor's approval of a local demo instead of a deployment is still needed. | Delivery/CI documentation. | Delivery phase |
| 11 | Ollama deployment topology is not fixed: architecture shows a local HTTP API; the repository tree lists Ollama in Docker Compose; foundation scope requires PostgreSQL and Redis in Compose and Ollama configurable locally. Exact model tag availability/license must be verified. **Resolved 2026-12-19:** Ollama runs directly on the server computer, not in Docker Compose, and is reached at `OLLAMA_BASE_URL`. It is optional: the API and the worker start without it. | Environment configuration and demo reproducibility. | Foundation/AI planning |
| 12 | Ports, environment-variable names and service hostnames are not specified. | `.env.example`, Compose and API client base URL. | Foundation scaffold |
| 13 | Crawl limits and execution limits (max pages, depth, rate, timeout, retries, concurrency) are required but no numeric defaults are given. **Resolved for discovery 2026-12-19:** 50 pages, 3 links deep, 1 page per second, 10 minutes in total, 30 seconds per page with 1 retry. A run may use fewer pages or less depth, never more. A 200 MB download cap covers the response-size rule in §15.1. Execution limits are still open. **Resolved for execution 2026-12-19:** one run at a time, up to 50 tests, 60 seconds per test, 15 minutes per run, and 1 retry for technical problems only. | Discovery and execution implementation. | Discovery/Execution modules |
| 14 | The algorithm/rules for inferring module dependencies from custom requirements (the Shopping Cart example) are not defined. **Resolved 2026-12-19:** a fixed list of words and phrases per module, not AI. An implied module that was not selected is suggested with the words that led to it, and the scope cannot be approved until the developer adds it or leaves it out. A module without discovered evidence is marked as an assumption. | AI planning and scope reconciliation. | AI planning module |
| 15 | Frontend styling: **partly resolved 2026-12-18** — the definition lists HTML5/CSS3 and the current client uses plain CSS; Bootstrap is not required. The design system and breakpoints remain unspecified. | Frontend implementation. | Frontend foundation |
| 16 | AI prompt templates, JSON-schema version, evidence-bundle size limits and model-output caps are unspecified. **Resolved 2026-12-19:** one request per approved module with an 8K context, at most 10 cases per run and 10 minutes in total. Evidence is limited to 9,000 characters of names and types, without example values, secrets or email addresses. Each run records the model and prompt version. | AI planning design and validation. | AI planning module |
| 17 | ADMIN moderation behavior ("moderate or disable abusive projects") and user-account management actions are not detailed. **Resolved 2026-12-20:** administrators can disable and re-enable accounts (not their own) and archive projects, which only an administrator can restore then. Both cancel active runs. They cannot change roles or see test-account passwords. **Changed by the owner 2026-12-26:** administrators see the list of projects with their owners, but cannot open, change or test someone else's project. They can disable all accounts of a role at once, and delete a disabled account with its projects; its audit records stay without a name. | Admin module scope. | Admin module |
| 18 | Isolation mechanism for browser/API worker jobs (separate process, container, resource limits) is required conceptually but not specified technically. **Resolved for discovery 2026-12-19:** the crawler runs in a worker process separate from the API, one crawl at a time. Execution may need more. **Resolved for execution 2026-12-19:** the same worker process, with a fresh browser profile and network proxy per test. | Execution architecture and deployment. | Execution module |
| 19 | Report export formats are deferred ("HTML/CSV/PDF can be later phases"); MVP export behavior is unspecified. **Resolved 2026-12-19:** CSV downloads, and pages that the browser prints or saves as PDF. No PDF software is added. | Reports module. | Reports module |
| 20 | Accessibility: **partly resolved 2026-12-18** — axe-core is in the stack and Accessibility is a selectable test category. Whether an accessibility test is required in the first demo is still unclear; the demo project contains one, so either answer is covered. | Quality scope and dependencies. | Execution/Delivery |
| 21 | Password policy, email verification, account lockout and rate limiting are not specified. **Partly resolved 2026-12-26:** 600 requests per minute and address, 20 for signing in and registering. No account lockout, because others could lock an account on purpose. Passwords stay with bcrypt, as the stack rules require; Argon2id would need the owner's decision. New accounts need a strong password: 10 to 72 characters with a small and a capital letter, a number and a symbol, no name or email address in it, and no common password. Older accounts keep theirs. **Changed by the owner 2026-12-26:** with a mail server set up, a new address must be confirmed with a 6-digit code, and signing up no longer tells whether an address is registered. People can also sign in with their Google account; VerityQA checks Google's signed ID token itself, without Firebase, and keeps its own accounts and JWT sessions. | Auth security and tests. | Authentication module |
| 22 | Test-account credential injection into Playwright/Newman (storage state format, secret handling at runtime) is not specified in detail. **Resolved 2026-12-19:** decrypted in worker memory during the run and inserted where a test uses `{{account.…}}`. It is removed from logs, traces and results. | Execution security. | Execution module |
| 23 | API pagination/filtering/sorting conventions are not specified. | List endpoints and frontend tables. | API foundation |
| 24 | `ApplicationConnection` uniqueness per project/environment and allowed-hosts serialization are not specified. **Resolved 2026-12-19:** connection names are unique per project (ignoring case); base URLs are unique per connection; allowed hosts are exact hostnames in a `text[]` column. | Database constraints. | Connections module |
| 25 | The 21-step workflow and the illustrative dialogue are examples of intended behavior; exact UI copy, HTTP statuses beyond those listed in §16.1, and selector strategy remain to be defined. **Resolved for API imports 2026-12-19:** repeat imports match endpoints by method and path and update them instead of creating duplicates. The full contract is in `docs/API.md`. | API/UI contracts and test assertions. | Before each module |
| 26 | **(2026-12-18)** How target ownership is verified before performance runs (DNS TXT record, served token file, or another method), and whether the same verification also gates discovery and functional runs. **Resolved 2026-12-19:** the owner serves a token file on the target. Verification is required before performance runs only; discovery and functional runs rely on the SSRF rules and allowed hosts. The check itself is built in Phase 10. | Abuse prevention; connections/environments design. | Connections module (schema), Performance module |
| 27 | **(2026-12-18)** Numeric caps for performance runs: maximum virtual users, request rate, duration (including soak), concurrent runs per user and platform-wide, and default thresholds. **Resolved 2026-12-19:** 50 virtual users, 50 requests per second and 5 minutes (15 for soak tests), ramp-up included; one run at a time on the whole platform. Pass mark: 95% of the requests under 1 second and fewer than 1% errors; the developer can change both. | Safety, worker sizing, UI validation. | Performance module |
| 28 | **(2026-12-18)** Performance data model: a separate `PerformanceRun` entity (implied by `/api/performance-runs`) or `TestRun` with `kind = PERFORMANCE`; how aggregate and per-endpoint time-series metrics are stored (JSONB on the run, a metrics table, or k6 JSON as an `EvidenceArtifact`). **Resolved 2026-12-19:** a separate `PerformanceRun` entity. Its summary, steps, endpoints and timeline are JSONB on the run, and k6's own output is an `EvidenceArtifact`. | Entities, migrations, reports. | Performance module (schema before Execution if `TestRun` is shared) |
| 29 | **(2026-12-18)** `Environment` vs `ApplicationConnection`: whether an environment belongs to a connection (connection 1-to-many environments) or to the project and references connections; and whether `environment` stays a column on the connection. **Resolved 2026-12-19:** a connection has many environments. The base URL lives on the environment; the connection has no base URL or environment column. | Schema, API contracts, run targeting. | Connections module |
| 30 | **(2026-12-18)** Scope of network-request capture during discovery: which requests are kept (same-origin only?), how they merge with imported endpoints, de-duplication/normalization of path parameters, and redaction rules. **Resolved 2026-12-19:** keep API calls to the connection's allowed hosts; store names and types, never values or bodies; replace IDs in paths with `{id}`; add them to the same endpoint list without changing imported endpoints. | Discovery and API inventory design. | Discovery module |
| 31 | **(2026-12-18)** Real-visitor analytics: which provider(s) (for example self-hosted Plausible or Matomo) and how credentials are stored. Deferred to a later phase. | Later enhancement. | Later phase |
| 32 | **(2026-12-18)** Infrastructure metrics source (CPU, memory, database, network, queue saturation) for the tested application; requires a user-supplied monitoring integration. Deferred. | Later enhancement. | Later phase |
| 33 | **(2026-12-18)** How a performance "interaction sequence" is expressed: a list of approved API endpoints only, or also browser-like page sequences; the schema of the configuration DSL compiled into the k6 template. **Resolved 2026-12-19:** API endpoints that the developer picks, at most 10, sent in order by every user. No browser pages. An optional sign-in request uses the stored test account. | Performance configuration and safety. | Performance module |
| 34 | **(2026-12-18)** Exact criteria for `INCONCLUSIVE` versus `FAILED`/`BLOCKED`, and whether run-level status needs a matching value. **Resolved 2026-12-19:** `FAILED` means a check was wrong, `BLOCKED` that the test could not start, `INCONCLUSIVE` that it started but could not finish. Runs need no matching status: a run without a single verdict ends as `ERROR`. | Execution results and reports. | Execution module |
| 35 | **(2026-12-18)** How "capacity" is computed from stepped load results (which thresholds, step sizes and stop conditions). **Resolved 2026-12-19:** the load rises in up to 10 equal steps of at least 10 seconds. The result is the last step that met the pass mark, and the run ends after the first step that missed it. | Performance reports. | Performance module |
| 36 | **(2026-12-18)** How rejection is expressed in the API (`POST /api/test-cases/:id/approve` with a decision body, a separate `/reject` route, or `PATCH` status), and whether test-case `DELETE` exists alongside archive for full CRUD. **Resolved 2026-12-19:** a separate `POST /api/test-cases/:id/reject` with an optional reason. `DELETE` archives. | Test cases API and Postman tests. | Test cases module |
| 37 | **(2026-12-18)** The administrator's "testing infrastructure monitoring" and "administrative summaries": which metrics are shown (queue depth, worker status, run counts) and from where. **Resolved 2026-12-20:** whether the database, Redis, the worker and the AI model are running; waiting and active jobs per queue from BullMQ; and counts of users, projects and runs, including runs with a technical problem in the last day, from PostgreSQL. | Admin module scope. | Administration module |
| 38 | **(2026-12-19)** Imports keep only a collection's metadata, so there is no approved Postman collection for Newman to run. Either store and review whole collections and run them with Newman, or keep the controlled HTTP runner as the only API runner. | API execution; §5.15. | Before delivery |

---

## 21. Source coverage map and extraction verification

### 21.1 Verification evidence

- Source file preserved at `docs/VerityQA_OpenCode_Project_Context.docx`.
- SHA-256: `69D58B0524E452E1B650244E4E77D0ACA9C8351CDA71153D228A6640131EE1E8`.
- DOCX core title: "VerityQA - OpenCode Project Context and Technical Requirements".
- Core subject: "Detailed product specification, module map, local AI model choice and text-based execution workflow".
- 377 paragraphs, 81 heading-styled paragraphs, 23 tables, 1 section.
- Header: "VERITYQA | PROJECT PROPOSAL & TECHNICAL DESIGN".
- Footer: "VerityQA • CS-301L Semester Project • Page".
- Embedded images: 0. Text boxes/shapes: 0. No separate footnotes/comments parts in the package.
- The extraction was performed with `python-docx` over the full document body and verified against the DOCX XML package; all tables were enumerated by row.

### 21.2 Table coverage

| Source table | Topic | Location in this document |
| --- | --- | --- |
| 1 | Project type, stack, automation, AI, course, date | §0, §1 |
| 2 | Important stack decision (NestJS/TypeORM; no Express/Prisma substitution) | §0 |
| 3 | Product positioning | §1 |
| 4 | Actors/roles/permissions | §3 |
| 5 | Example test-run configuration | §4.3 |
| 6 | Free/open-source resource strategy | §7 |
| 7 | No drop-in open-source AI discovery engine | §7.1 |
| 8 | Website discovery pipeline | §8.1 |
| 9 | AI output JSON contract | §8.4 |
| 10 | Test configuration fields | §9.1 |
| 11 | Example test scenarios | §9.2 |
| 12 | Execution lifecycle statuses | §9.3 |
| 13 | Logical architecture | §10.1 |
| 14 | Stack and responsibilities | §6 |
| 15 | PostgreSQL/TypeORM entities | §11 |
| 16 | REST API design | §12 |
| 17 | Frontend screens | §13 |
| 18 | Repository/folder structure | §14 |
| 19 | CS-301L compliance matrix | §16 |
| 20 | Minimum Postman test suite | §16.1 |
| 21 | Suggested development phases | §17.1 |
| 22 | Risks and mitigations | §17.2 |
| 23 | Final implementation recommendation | §18 |

### 21.3 Section coverage

All 18 source sections are represented: executive summary and vision (§1); problem/objectives/boundaries (§2); actors/roles (§3); end-to-end workflows (§4); core modules (§5); free/open-source strategy (§7); AI discovery/test planning (§8); test configuration/execution (§9); architecture/technical design (§6, §10); data model (§11); REST API (§12); frontend (§13); repository structure (§14); security/privacy/isolation (§15); CS-301L compliance/test plan (§16); roadmap/risks/acceptance criteria (§17); references (§18); consolidated definition/stable decisions (§19).

### 21.4 Implementation status

This document is a specification, not a status report. Current implementation status is in `docs/IMPLEMENTATION_PLAN.md` §7.

### 21.5 Expanded product definition (2026-12-18)

- Source preserved verbatim at `docs/PRODUCT_DEFINITION.md` (17 sections).
- Differences adopted into this document are marked **[Owner decision 2026-12-18]**: revision summary (§0), product definition and boundaries (§1), scope and later enhancements (§2.3–§2.4), roles (§3), performance workflow (§4.4a), module requirements (§5.3–§5.16), stack (§6, §7), discovery and API pipelines (§8.1, §8.3), test types and statuses (§9.1, §9.3), architecture (§10), entities (§11), API (§12), screens (§13), folder structure (§14), performance safety (§15.4), compliance and acceptance (§16, §17), references (§18), consolidated decisions (§19) and new open decisions (§20 items 26–37).
- Sections of the definition that restate existing requirements (authentication, project management, audit trail, local AI, CS-301L alignment) were checked and found consistent with the existing text.
