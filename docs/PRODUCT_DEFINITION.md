# VerityQA — Expanded Product Definition (owner-supplied, 2026-12-18)

> **Provenance:** Supplied by the project owner on 2026-12-18 and preserved here verbatim as a source document. Where it differs from `docs/VerityQA_OpenCode_Project_Context.docx`, this definition prevails. `docs/PROJECT_SPEC.md` is the structured, implementation-ready interpretation of both sources and records the remaining open decisions (§20).

---

# VERITYQA
## AI-Assisted Software Testing, API Validation, Performance Analysis and Quality Assurance Platform

### 1. Project Overview

**Project Name:** VerityQA  
**Project Category:** Full-Stack Web Application / Software Quality Assurance / AI-Assisted Testing  
**Project Type:** AI-powered Software Testing and Quality Assurance Platform

### Abstract

VerityQA is an AI-assisted Software Testing and Quality Assurance platform designed to help developers, software teams, and organizations evaluate the functionality, reliability, performance, and overall quality of their web applications and APIs.

The platform allows users to provide an existing website URL or domain, connect an application or testing environment, and import API definitions through Postman collections or OpenAPI specifications. VerityQA analyzes the connected application, discovers accessible website pages and functionality, identifies API endpoints, and develops an understanding of the application's structure.

Using locally hosted artificial intelligence, VerityQA analyzes the discovered functionality and user-provided requirements to generate relevant test cases. These test cases cover functional behavior, API correctness, negative scenarios, edge cases, integration behavior, regression testing, and performance testing.

Developers can review and approve the proposed test cases before execution. The platform then performs actual automated tests using browser automation, API execution engines, and load-testing tools. It captures execution evidence, analyzes failures, evaluates application performance under different traffic conditions, identifies potential bottlenecks, and provides comprehensive testing reports.

VerityQA combines deterministic software testing tools with locally hosted AI to provide a more accessible and comprehensive software quality assurance solution without depending on paid AI APIs.

### 2. Problem Statement

Software testing is an essential part of application development, but comprehensive testing often requires significant time, technical knowledge, and resources.

Developers frequently face several challenges:

- Identifying all the important functionality and API endpoints of an existing website.
- Writing comprehensive test cases for normal, invalid, and unexpected user behavior.
- Verifying whether APIs are functioning correctly and returning expected responses.
- Identifying broken pages, buttons, forms, workflows, and integrations.
- Testing applications under different levels of concurrent user activity.
- Understanding how much traffic an application can handle before performance starts degrading.
- Identifying slow endpoints, bottlenecks, unexpected failures, and potential breaking points.
- Understanding test failures through logs, response data, and execution evidence.
- Maintaining testing history and generating understandable quality reports.

Traditional testing tools often require users to manually configure test scenarios, execute individual tests, and interpret the results. Basic AI testing assistants may generate test scripts or suggestions but do not necessarily provide a complete discovery, execution, evidence collection, and reporting workflow.

VerityQA addresses these challenges by combining automated discovery, AI-assisted test generation, controlled test execution, performance testing, and centralized reporting in one platform.

### 3. Project Objectives

The primary objectives of VerityQA are:

1. Provide a centralized platform for testing existing websites and APIs.
2. Automatically discover accessible website functionality and API endpoints.
3. Analyze application structure and identify important testing requirements.
4. Generate relevant functional, negative, edge-case, and regression test cases using local AI.
5. Allow developers to review and approve test cases before execution.
6. Execute actual browser-based and API-based automated tests.
7. Validate API availability, correctness, response structures, and performance.
8. Evaluate application behavior under simulated concurrent users and different traffic conditions.
9. Identify potential performance bottlenecks, failure points, and capacity limitations.
10. Collect execution evidence and provide AI-assisted failure analysis.
11. Generate centralized reports, historical comparisons, and testing analytics.
12. Provide an affordable, extensible solution using open-source technologies and local AI.

### 4. Target Users and User Roles

**Developer**

Developers are the primary users of VerityQA. They can create projects, connect websites, import API definitions, configure test environments, specify application requirements, review generated test cases, execute testing sessions, and examine reports.

Developer capabilities include:

- Managing personal projects.
- Connecting authorized applications.
- Viewing discovered pages and endpoints.
- Creating and managing requirements.
- Generating and approving test cases.
- Running functional, API, and performance tests.
- Viewing test results, evidence, and historical reports.

**Administrator**

Administrators oversee the platform and its users.

Administrator capabilities include:

- Managing registered users.
- Monitoring projects and system activity.
- Viewing protected audit records.
- Managing user access and account status.
- Monitoring testing infrastructure and system-level activity.
- Accessing administrative summaries.

Project ownership and role-based permissions ensure that users can only access resources they are authorized to manage.

### 5. Core Application Concept and Workflow

The central concept of VerityQA is simple: a developer provides an application to test, and VerityQA evaluates that application through automated testing and provides understandable results.

#### Step 1: Connect an Application

A developer creates a project and provides the website URL or domain.

The application can also be connected through:

- A website URL.
- A staging or testing environment.
- An imported Postman collection.
- An OpenAPI specification in JSON or YAML format.
- A future localhost connection through a dedicated local testing agent.

The developer defines the authorized testing environment and any required authentication information.

#### Step 2: Discover the Website

VerityQA examines the accessible website and builds an application inventory.

It discovers and records relevant information such as:

- Publicly accessible pages and routes.
- Navigation links.
- Buttons and interactive elements.
- Forms and input fields.
- Search and filtering interfaces.
- Login and registration interfaces.
- Important user workflows.
- Relevant browser-generated network requests.
- Accessible application functionality.

Crawlee and Playwright provide the website discovery and browser automation capabilities.

The discovery process is intended to understand what the application contains and how its accessible functionality is organized.

A website URL alone does not guarantee access to every internal API. Imported Postman collections and OpenAPI specifications provide additional API definitions and contract information.

#### Step 3: Discover and Analyze APIs

VerityQA identifies available APIs through imported definitions and relevant network requests observed during website interaction.

For each identified endpoint, the platform maintains information such as:

- API name or description.
- HTTP method: GET, POST, PUT, PATCH, DELETE.
- Endpoint path.
- Required parameters.
- Request headers.
- Authentication requirements.
- Request body structure.
- Expected response structure.
- Available example responses.
- Relevant validation requirements.

The result is an organized API inventory associated with the connected application.

#### Step 4: AI-Assisted Application Understanding

VerityQA uses its local AI model to analyze the collected discovery information, API definitions, and developer-provided requirements.

The AI identifies logical application modules, for example:

- Authentication.
- User Management.
- Product Catalog.
- Shopping Cart.
- Checkout.
- Orders.
- Payments.
- Profile Management.

It also identifies relationships between modules and suggests functionality that deserves testing.

For example, when a developer selects Checkout, the platform may recommend including Cart and Authentication because they are dependencies of the checkout workflow.

The developer remains in control of the final testing scope.

#### Step 5: Define Testing Requirements

The developer selects the application modules and specifies which types of testing are required.

Testing configurations may include:

- Functional testing.
- API testing.
- Negative testing.
- Edge-case testing.
- Integration testing.
- Regression testing.
- Performance testing.
- Load testing.
- Stress testing.
- Spike testing.
- Soak testing.
- Accessibility testing.

Developers can also submit custom natural-language requirements.

Example:

"Test whether a user can add a product to the shopping cart, increase or decrease its quantity, remove the product, and proceed to checkout."

VerityQA analyzes the requirement and identifies the related application functionality and endpoints.

#### Step 6: Generate and Review Test Cases

The local AI model generates structured test cases based on discovered functionality, API definitions, application modules, and developer requirements.

A test case contains:

- Test case title and description.
- Associated application module.
- Testing category.
- Preconditions.
- Input data.
- Execution steps.
- Expected outcome.
- Priority.
- Relevant website page or API endpoint.
- Relevant assertions.

The developer can review, edit, approve, reject, or archive generated test cases.

Only approved test cases are eligible for execution.

#### Step 7: Execute Automated Testing

VerityQA executes approved test cases using the appropriate testing engines.

**Browser testing:** Playwright executes actual browser interactions against the connected website.

**API testing:** Newman executes approved Postman collections, while a controlled HTTP runner supports structured API scenarios and assertions.

**Performance testing:** A dedicated load-testing engine evaluates the application's behavior under simulated concurrent user activity.

The platform captures actual execution outcomes rather than merely generating theoretical test scripts.

#### Step 8: Results and Analysis

After execution, VerityQA stores the test results and associated evidence.

The system evaluates successful, failed, blocked, skipped, and inconclusive test cases.

AI-assisted analysis explains failures using available execution evidence, response information, logs, and traces.

#### Step 9: Reports and Historical Testing

Developers receive a centralized overview of application quality, API status, functional test results, performance behavior, failures, and historical comparisons.

Reports remain associated with their project and testing environment.

---

### 6. Main Functional Modules

#### 6.1 Authentication and User Management

Secure registration, login, logout, password hashing, session/token handling, and role-based authorization.

Two principal roles are Administrator and Developer.

#### 6.2 Project and Workspace Management

Each developer can manage multiple testing projects.

A project contains its name, description, website, application connections, testing environments, requirements, discovery information, test cases, execution history, and reports.

Core project functionality includes creation, listing, searching, filtering, viewing, editing, and deletion.

#### 6.3 Application Connections and Environment Management

This module manages the applications connected to VerityQA.

It supports different environments such as development, staging, and testing, with their respective URLs and configuration.

Application connections include authorized domains, API definitions, and environment-specific testing information.

#### 6.4 Website Discovery Engine

The discovery engine identifies accessible website functionality.

It examines pages, forms, buttons, navigation, input fields, links, and relevant interactions.

It provides a structured representation of the application's user-facing functionality.

#### 6.5 API Import and Endpoint Discovery

This module supports Postman collection and OpenAPI imports.

It extracts endpoint definitions, HTTP methods, request schemas, response information, authentication requirements, and other available API metadata.

The API inventory is linked to the corresponding project and application.

#### 6.6 AI-Assisted Requirements and Application Analysis

The AI analysis module understands the discovered application structure and developer-provided requirements.

It identifies functional modules, relationships, dependencies, possible testing scenarios, and testing priorities.

It can also identify potential missing scenarios based on the available evidence.

#### 6.7 Test Case Management

This module manages manually created and AI-generated test cases.

It supports test case creation, editing, categorization, prioritization, review, approval, rejection, archival, and association with application modules and endpoints.

#### 6.8 Test Execution Configuration

This module manages the configuration of each testing session.

It includes:

- Selected application modules.
- Selected test cases.
- Testing categories.
- Target environment.
- Browser configuration.
- API execution settings.
- Concurrent user configuration for performance tests.
- Execution limits and duration.
- Approved testing scope.

#### 6.9 Browser and Functional Testing Engine

This module executes automated browser-based tests.

It evaluates actual application behavior, including:

- Page accessibility.
- Navigation.
- Form submissions.
- User interactions.
- Expected interface changes.
- Authentication flows.
- User workflows.
- Failed or broken interactions.

Playwright provides browser automation and captures relevant screenshots and execution traces.

#### 6.10 API Testing and Validation Engine

This is one of the central components of VerityQA.

It evaluates whether an application's APIs are functioning correctly and whether their behavior matches the expected contract.

API testing covers:

**Endpoint availability**
- Whether the endpoint responds.
- Whether the HTTP method is supported.
- Whether expected routes are accessible.

**HTTP response validation**
- HTTP status codes.
- Response headers.
- Content types.
- Response time.
- Error responses.

**Request validation**
- Required parameters.
- Missing fields.
- Invalid data types.
- Invalid payloads.
- Authentication and authorization.

**Response validation**
- Expected response structure.
- Required fields.
- Data types.
- Schema conformity.
- Expected values and business rules.

**Functional API testing**
- CRUD operations.
- Resource creation and retrieval.
- Record updates and deletion.
- Relationships between resources.
- Multi-step workflows.

**Negative and edge-case testing**
- Invalid requests.
- Missing authentication.
- Unauthorized operations.
- Invalid identifiers.
- Unexpected inputs.
- Boundary conditions.
- Error handling.

For example, VerityQA can test a shopping application's product, cart, and checkout APIs and evaluate whether each operation behaves correctly.

Each endpoint receives its own testing results, including passed or failed assertions, observed responses, execution duration, and relevant failure evidence.

#### 6.11 Performance, Load and Scalability Testing

VerityQA also evaluates how an application behaves when multiple users access it simultaneously.

This extends testing beyond whether an application works for one user and examines whether it continues working under increasing traffic.

The performance testing module supports several testing approaches:

**Load Testing**

Simulates an expected number of concurrent users to evaluate application behavior under normal and anticipated traffic.

**Stress Testing**

Gradually increases traffic beyond the expected operating level to identify performance degradation and potential breaking points.

**Spike Testing**

Introduces sudden increases or decreases in simulated traffic to examine how the application handles unexpected changes in demand.

**Soak Testing**

Maintains a sustained load over an extended period to identify gradual performance degradation, resource leaks, or instability.

**Capacity Testing**

Examines the highest tested concurrency and request volume that the application can sustain while meeting defined performance and reliability thresholds.

##### Simulated User Activity

A developer can configure a performance test with parameters such as:

- Number of virtual users.
- Concurrent user limit.
- Ramp-up period.
- Test duration.
- Requests per user.
- User interaction sequence.
- Waiting time between actions.
- Performance acceptance thresholds.

For example, a test might simulate 100, 500, or 1,000 virtual users accessing a website and performing different operations.

The platform evaluates how the application responds as concurrent activity increases.

##### Performance Metrics

VerityQA records and analyzes:

- Total virtual users.
- Active simulated users.
- Requests per second.
- Total requests.
- Successful requests.
- Failed requests.
- HTTP error rates.
- Average response time.
- Median response time.
- 90th, 95th, and 99th percentile response times.
- Throughput.
- Timeout frequency.
- Endpoint-specific latency.
- Performance degradation under increasing load.

Where infrastructure monitoring is available, additional metrics include:

- CPU utilization.
- Memory utilization.
- Database connection utilization.
- Database query performance.
- Network utilization.
- Worker and queue saturation.

##### Identifying Bottlenecks and Potential Failure Points

The platform evaluates which parts of an application begin degrading under increasing traffic.

Examples include:

- A login endpoint becoming significantly slower.
- Product searches generating excessive response times.
- Checkout requests timing out during high traffic.
- Database-backed operations becoming increasingly slow.
- APIs returning excessive 500-series errors.
- Background queues accumulating unfinished jobs.
- Authentication services becoming overloaded.
- Application response times increasing sharply when concurrency rises.

VerityQA identifies the affected endpoint or workflow, the traffic conditions associated with the failure, observed error patterns, and available supporting evidence.

It also provides likely explanations for the observed behavior where sufficient evidence exists.

The distinction between an observed failure and a suspected underlying cause remains clear.

##### Website Capacity Estimation

Performance results are used to estimate application capacity.

For example:

- The application sustained 100 concurrent virtual users within the selected thresholds.
- At 250 users, response times increased considerably.
- At 500 users, request failures and timeouts became more frequent.
- A particular API endpoint became a bottleneck before the rest of the application.

These figures are illustrative, not predetermined results.

The capacity report identifies the highest tested load meeting the configured acceptance criteria, the conditions under which performance degraded, and the limitations of the testing environment.

It does not claim an exact universal maximum capacity for production because actual capacity also depends on infrastructure, deployment configuration, database resources, network conditions, and traffic patterns.

##### Real Visitor Traffic Versus Simulated Traffic

VerityQA distinguishes between two types of user activity:

1. **Simulated traffic:** Virtual users generated by performance tests to evaluate concurrent usage and capacity.
2. **Real visitor analytics:** Actual website visitors and sessions obtained through connected analytics or application monitoring data.

A website URL alone does not reveal its real-time visitor count. Real visitor information requires access to an analytics or monitoring source.

Where such data is available, VerityQA can present real visitor trends alongside synthetic performance-testing results.

#### 6.12 Test Results, Evidence and Failure Analysis

This module stores the outcomes of executed test cases.

It includes:

- Passed tests.
- Failed tests.
- Blocked tests.
- Skipped tests.
- Execution duration.
- Error messages.
- API request and response information.
- HTTP status codes.
- Browser screenshots.
- Execution traces.
- Sanitized logs.
- Relevant performance measurements.

The AI failure analysis component examines available evidence and generates understandable explanations of failures.

It identifies the observed problem, affected component, relevant evidence, possible causes, and potential severity.

AI explanations do not replace the underlying execution results.

#### 6.13 Reports, Dashboard and Testing History

The dashboard presents a centralized overview of the application and its testing activity.

Project-level reports include:

- Overall test execution summary.
- Total test cases.
- Passed, failed, blocked, and skipped tests.
- API endpoint health.
- Functional testing results.
- Performance testing metrics.
- Average and percentile response times.
- Request failure rates.
- Throughput and concurrency results.
- Identified bottlenecks.
- Potential risk areas.
- Historical comparisons.

Testing history allows developers to compare different executions and identify whether application quality and performance are improving or deteriorating.

#### 6.14 Administration and Audit Trail

The administration module manages platform users and protected administrative information.

The activity audit trail records successful important actions, including the acting user, action performed, affected record, and timestamp.

Administrators can access protected audit records.

Passwords, authentication tokens, and other secrets are never stored in the audit trail.

#### 6.15 Localhost Testing Agent

A future extension of VerityQA supports applications that are not publicly accessible.

A dedicated local Node.js agent allows developers to connect authorized localhost applications and execute browser tests within their local environment.

This supports development servers, internal applications, and private test environments that cannot be accessed directly by a remote testing service.

---

### 7. Local Artificial Intelligence

VerityQA uses a locally hosted AI architecture.

**Selected AI runtime:**
- Ollama.
- Qwen3.5 4B.

The model is responsible for interpreting application discovery data, understanding developer requirements, identifying relevant application modules, recommending test scenarios, generating structured test cases, and analyzing execution failures.

AI is used throughout the testing lifecycle:

1. Application functionality understanding.
2. Module identification.
3. Requirement interpretation.
4. Testing scope recommendations.
5. Test case generation.
6. Missing-scenario recommendations.
7. Failure analysis.
8. Performance anomaly interpretation.
9. Report explanations.

The AI produces structured recommendations and analysis. Actual browser interactions, API calls, assertions, and performance measurements are performed by deterministic testing engines.

This distinction ensures that test results are based on observed application behavior rather than AI-generated assumptions.

The platform is designed to avoid mandatory paid hosted AI APIs.

**Development environment distinction:** Claude Opus 5.5 is the coding assistant used during the development of VerityQA. It is not the runtime AI dependency of the finished platform.

---

### 8. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, React Router, TypeScript, HTML5, CSS3, JavaScript |
| Shared frontend state | Context API, custom hooks |
| Backend | Node.js, NestJS 11 |
| API architecture | REST APIs |
| Database | PostgreSQL |
| ORM | TypeORM |
| Background processing | BullMQ |
| Job storage and queue broker | Redis |
| Local AI runtime | Ollama |
| AI model | Qwen3.5 4B |
| Website discovery | Crawlee |
| Browser automation | Playwright |
| API collection execution | Newman |
| API collection parsing | Postman Collection SDK |
| API specification parsing | OpenAPI parser |
| Generated API scenarios | Controlled HTTP runner |
| Performance and load testing | k6 |
| Accessibility testing | axe-core |
| Local testing extension | Node.js CLI agent |
| Infrastructure | Docker Compose |
| CI and quality workflow | GitHub Actions |
| API verification | Postman |
| Version control | Git and GitHub |

The dedicated load-testing engine extends the originally selected automation stack to support genuine concurrent-user and capacity testing. Playwright remains the browser automation engine; it is not treated as a replacement for a dedicated load-testing tool.

---

### 9. Conceptual System Architecture

VerityQA consists of interconnected application layers.

**Frontend Layer**

Provides authentication, project management, application connections, discovery views, requirements, test case management, execution configuration, results, dashboards, and reports.

**Backend Layer**

Coordinates authentication, authorization, project management, application connections, discovery, API imports, AI orchestration, test management, execution, evidence management, and reporting.

**Database Layer**

Maintains users, projects, environments, discovered application information, API endpoints, requirements, test cases, test runs, results, evidence references, and audit information.

**AI Layer**

Uses Ollama and Qwen3.5 4B for application understanding, test generation, recommendations, and failure analysis.

**Automation Layer**

Contains the website discovery engine, Playwright browser automation, Newman API collection execution, controlled HTTP runner, and k6 performance testing.

**Background Processing Layer**

Uses BullMQ and Redis for long-running discovery jobs, AI tasks, test execution, performance sessions, and other asynchronous operations.

**Evidence and Reporting Layer**

Stores execution results and supporting evidence and provides historical analysis and project-level reporting.

---

### 10. Conceptual Database Structure

The application maintains related records representing users, projects, connections, discovered functionality, test definitions, executions, and results.

The main conceptual entities include:

| Entity | Purpose |
|---|---|
| User | Registered platform users and roles |
| Project | Application testing projects |
| ApplicationConnection | Connected website or application |
| Environment | Development, staging, and testing environments |
| DiscoveryRun | Website/API discovery sessions |
| DiscoveredPage | Discovered website pages and UI information |
| ApiEndpoint | API endpoint inventory and definitions |
| Requirement | Developer-provided testing requirements |
| TestCase | Manual and AI-generated test cases |
| TestRun | Individual execution sessions |
| TestResult | Result of an executed test case or API scenario |
| EvidenceArtifact | Screenshots, traces, logs, and other evidence references |
| AuditLog | Important successful user and administrative actions |

Core relationships connect projects to their owners, application connections, environments, requirements, discovery results, endpoints, and test cases.

Test runs are associated with approved test cases and environments. Test results are associated with their executions and corresponding evidence. Audit records identify the user responsible for important actions.

---

### 11. Expected REST API Surface

The backend provides REST endpoints across authentication, project management, application discovery, testing, reporting, and administration.

Representative endpoint groups include:

**Authentication**
- POST /api/auth/register
- POST /api/auth/login
- POST /api/auth/logout
- GET /api/users/me

**Projects**
- POST /api/projects
- GET /api/projects
- GET /api/projects/:id
- PATCH /api/projects/:id
- DELETE /api/projects/:id

**Application Connections and Discovery**
- POST /api/projects/:id/connections
- GET /api/projects/:id/connections
- POST /api/projects/:id/discovery-runs
- GET /api/projects/:id/discovery-runs

**API Imports**
- POST /api/projects/:id/api-imports
- GET /api/projects/:id/api-endpoints

**Requirements and Test Cases**
- POST /api/projects/:id/requirements
- POST /api/projects/:id/test-plan/generate
- GET /api/projects/:id/test-cases
- PATCH /api/test-cases/:id
- POST /api/test-cases/:id/approve

**Test Execution**
- POST /api/projects/:id/test-runs
- GET /api/test-runs/:id
- GET /api/test-runs/:id/results
- POST /api/test-runs/:id/cancel

**Performance Testing**
- POST /api/projects/:id/performance-runs
- GET /api/performance-runs/:id
- GET /api/performance-runs/:id/results

**Reports and Administration**
- GET /api/projects/:id/reports/summary
- GET /api/projects/:id/reports/history
- GET /api/admin/audit-logs

These represent the intended API surface rather than a claim that every endpoint is already implemented.

---

### 12. Main Application Screens

The user-facing application includes:

1. **Login and Registration:** Secure account access.
2. **Dashboard:** Project summaries, testing activity, and overall quality indicators.
3. **Projects:** Project listing, searching, filtering, creation, and management.
4. **Project Details:** Application connection, environments, discovery information, and endpoint inventory.
5. **Application Discovery:** Discovered pages, forms, functionality, and API endpoints.
6. **Requirements and Test Planning:** Custom requirements, test scope, and AI recommendations.
7. **Test Case Management:** Test case listing, editing, reviewing, and approval.
8. **Test Execution:** Test configuration, execution progress, and run management.
9. **Results and Evidence:** Functional and API results, failures, screenshots, logs, and traces.
10. **Performance Analysis:** Virtual users, throughput, response-time distributions, error rates, and bottlenecks.
11. **Reports and History:** Project-level summaries and historical testing comparisons.
12. **Administration:** User management and protected audit activity.

These screens provide more than the minimum five functional routes required for the semester project.

---

### 13. CS-301L Semester Project Requirements Alignment

VerityQA is designed to satisfy the full-stack application requirements of CS-301L.

| Academic requirement | VerityQA functionality |
|---|---|
| At least 5 functional routes/screens | Login, dashboard, projects, project details, test cases, execution, reports, administration |
| Responsive React interface | Responsive application dashboard and project workflows |
| Reusable React components | Shared layouts, forms, tables, navigation, cards, and UI elements |
| Controlled forms and state | Authentication, project forms, test configurations, and shared application state |
| Context API or Redux and custom hook | Shared user/project/application state |
| At least 8 REST endpoints across 3 business modules | Authentication, projects, connections, discovery, test management, execution, reports |
| At least 4 related PostgreSQL entities | User, Project, ApplicationConnection, TestCase, TestRun, TestResult, and related entities |
| CRUD for at least 2 core entities | Project and Test Case management |
| Authentication and 2 roles | Administrator and Developer |
| Password hashing and protected APIs | Secure user authentication and backend authorization |
| Frontend/backend validation | Form validation, DTOs, NestJS ValidationPipe, meaningful error responses |
| Postman collection with 10 test cases | Authentication, CRUD, invalid input, authorization, and end-to-end workflow tests |
| Activity audit trail | Protected logging of successful important operations |
| GitHub Actions | Automated build and quality checks |
| GitHub collaboration | Contributions from project group members |
| Working demonstration | Live deployment or reproducible instructor-approved local application |

The multi-entity workflow includes creating a project, connecting an application, discovering API endpoints, generating test cases, executing them, and storing results.

The audit trail records successful important create, update, and delete operations, and unauthorized operations do not generate successful-change audit entries.

---

### 14. Testing and Quality Assurance Capabilities

VerityQA evaluates applications across multiple testing dimensions.

| Testing category | Main purpose |
|---|---|
| Functional | Verifies that features behave as expected |
| API | Checks endpoint availability, contracts, responses, and business rules |
| Negative | Validates behavior under invalid input and unauthorized requests |
| Edge case | Examines boundary conditions and unusual inputs |
| Integration | Checks communication between application modules and APIs |
| Regression | Re-evaluates existing functionality after application changes |
| Browser/UI | Tests pages, navigation, forms, and interactions |
| Performance | Measures application responsiveness and throughput |
| Load | Evaluates behavior under expected concurrent usage |
| Stress | Identifies performance degradation beyond expected load |
| Spike | Tests sudden changes in traffic |
| Soak | Identifies instability during sustained testing |
| Accessibility | Evaluates selected accessibility requirements |

Test outcomes are associated with the relevant test session, application environment, and execution evidence.

---

### 15. Example End-to-End Scenario

Consider an existing online shopping website.

A developer connects its domain to VerityQA and imports its Postman collection or OpenAPI specification.

VerityQA discovers accessible application pages, including login, product listing, product details, shopping cart, and checkout. It also identifies API endpoints associated with product retrieval, cart management, authentication, and order creation.

The AI analyzes the application and identifies the main functional modules.

The developer selects Authentication, Product Catalog, Shopping Cart, and Checkout.

The developer specifies:

"Verify that users can log in, view products, add products to the cart, update quantities, remove products, and complete checkout."

VerityQA generates relevant test cases and the developer approves them.

The platform executes the approved browser and API tests.

The results show which features work, which endpoints return expected responses, and which operations fail.

The developer then performs a performance test by simulating increasing numbers of users accessing the shopping website.

The platform measures request rates, response times, concurrent activity, error rates, and endpoint-level performance.

It identifies whether product searches, login operations, cart updates, or checkout requests begin slowing down or failing under increased traffic.

The final report contains:

- Application discovery summary.
- Discovered API inventory.
- Functional testing results.
- API endpoint results.
- Failed and passed test cases.
- Screenshots and execution evidence.
- Performance measurements.
- Simulated traffic and concurrent-user results.
- Potential bottlenecks and failure points.
- Estimated tested capacity.
- AI-assisted explanations.
- Historical testing information.

This gives developers an overall picture of both application correctness and performance under the tested conditions.

---

### 16. Security, Reliability and Testing Boundaries

VerityQA is intended for authorized application testing.

Application connections and execution are restricted to approved targets and environments.

The platform maintains authentication, authorization, resource ownership, input validation, and sensitive-data protection.

Discovery is read-oriented. Automated tests are subject to approved execution scope, particularly when operations create, update, or delete application data.

API imports and execution environments are treated as untrusted inputs. Imported scripts are not automatically trusted.

AI-generated testing scenarios are structured and validated before execution. Unrestricted AI-generated commands are not part of the testing architecture.

Performance tests are intended for authorized environments with controlled limits. High-volume testing is not treated as ordinary browsing and is not silently directed at production applications.

The reliability of failure diagnosis depends on the available evidence. Without application-side telemetry, VerityQA can identify observed slowdowns and failure patterns but cannot always determine the exact internal cause.

---

### 17. Expected Project Outcome

VerityQA is intended to provide a unified platform where developers can connect an existing application and evaluate its quality through automated discovery, AI-assisted test generation, actual browser and API execution, and performance analysis.

Its core value is the integration of several capabilities:

- Understanding what an application contains.
- Identifying which parts should be tested.
- Generating relevant test cases.
- Executing real tests.
- Validating application APIs.
- Measuring performance under simulated concurrent traffic.
- Identifying potential bottlenecks and breaking points.
- Analyzing failures with supporting evidence.
- Maintaining a centralized testing history.
- Presenting understandable quality and performance reports.

The platform is not intended to replace professional software testing judgment. It provides developers with a more integrated way to discover application functionality, test its behavior, evaluate performance, and understand potential weaknesses.

**VerityQA: Discover. Test. Validate. Analyze.**
