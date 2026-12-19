import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import type { HttpMethod } from '../database/entities/api-endpoint.enums';
import type { EnvironmentType } from '../database/entities/environment.enums';
import type { TestCase } from '../database/entities/test-case.entity';
import type { TestResultStatus } from '../database/entities/test-run.enums';

export interface ReportEnvironment {
  id: string;
  name: string;
  type: EnvironmentType;
  baseUrl: string;
  connectionName: string;
}

/** An approved test and what its newest run proved. */
export interface LatestTest extends Pick<
  TestCase,
  'projectId' | 'title' | 'module' | 'type' | 'priority'
> {
  testCaseId: string;
  steps: TestCase['stepsJson'];
  endpointMethod: HttpMethod | null;
  endpointPath: string | null;
  /** Null when the test has not run since it was approved. */
  status: Exclude<TestResultStatus, TestResultStatus.SKIPPED> | null;
  errorSummary: string | null;
  durationMs: number | null;
  testRunId: string | null;
  testedAt: Date | null;
}

export interface FrequentFailure {
  testCaseId: string;
  title: string;
  /** Runs with a verdict. */
  runs: number;
  failed: number;
}

export interface RecentRun {
  kind: 'TEST' | 'PERFORMANCE';
  id: string;
  projectId: string;
  projectName: string;
  environmentName: string;
  status: string;
  createdAt: Date;
}

export interface ActiveProject {
  id: string;
  name: string;
  lastRunAt: Date | null;
}

/** Read-only queries that span several tables. */
@Injectable()
export class ReportQueries {
  constructor(private readonly dataSource: DataSource) {}

  /** Environments that have been tested, the last one first. */
  findEnvironments(projectId: string): Promise<ReportEnvironment[]> {
    return this.dataSource.query(
      `SELECT e.id, e.name, e.type, e.base_url AS "baseUrl", c.name AS "connectionName"
         FROM environments e
         JOIN application_connections c ON c.id = e.connection_id
         JOIN (
           SELECT environment_id, MAX(created_at) AS last_run_at
             FROM (
               SELECT environment_id, created_at FROM test_runs WHERE project_id = $1
               UNION ALL
               SELECT environment_id, created_at FROM performance_runs WHERE project_id = $1
             ) runs
            GROUP BY environment_id
         ) tested ON tested.environment_id = e.id
        ORDER BY tested.last_run_at DESC, e.id`,
      [projectId],
    );
  }

  /**
   * Every approved test with its newest result. A result from before the
   * approval is left out, because the test may have been another one then. So
   * is a skipped one, because it says nothing.
   */
  findLatestTests(
    projectIds: string[],
    environmentId: string | null = null,
  ): Promise<LatestTest[]> {
    return this.dataSource.query(
      `SELECT t.id AS "testCaseId", t.project_id AS "projectId", t.title, t.module,
              t.type, t.priority, t.steps_json AS steps,
              ep.method AS "endpointMethod", ep.path AS "endpointPath",
              latest.status, latest.error_summary AS "errorSummary",
              latest.duration_ms AS "durationMs", latest.test_run_id AS "testRunId",
              latest.created_at AS "testedAt"
         FROM test_cases t
         LEFT JOIN api_endpoints ep ON ep.id = t.target_endpoint_id
         LEFT JOIN LATERAL (
           SELECT r.status, r.error_summary, r.duration_ms, r.test_run_id, run.created_at
             FROM test_results r
             JOIN test_runs run ON run.id = r.test_run_id
            WHERE r.test_case_id = t.id
              AND r.status <> 'SKIPPED'
              AND run.created_at >= t.reviewed_at
              AND ($2::uuid IS NULL OR run.environment_id = $2)
            ORDER BY run.created_at DESC
            LIMIT 1
         ) latest ON TRUE
        WHERE t.project_id = ANY($1) AND t.status = 'APPROVED'
        ORDER BY t.module, t.created_at, t.id`,
      [projectIds, environmentId],
    );
  }

  /** Tests that failed at least once in these runs, the worst first. */
  findFrequentFailures(testRunIds: string[]): Promise<FrequentFailure[]> {
    return this.dataSource.query(
      `SELECT r.test_case_id AS "testCaseId", t.title, COUNT(*)::int AS runs,
              (COUNT(*) FILTER (WHERE r.status = 'FAILED'))::int AS failed
         FROM test_results r
         JOIN test_cases t ON t.id = r.test_case_id
        WHERE r.test_run_id = ANY($1) AND r.status IN ('PASSED', 'FAILED')
        GROUP BY r.test_case_id, t.title
       HAVING COUNT(*) FILTER (WHERE r.status = 'FAILED') > 0
        ORDER BY failed DESC, runs, t.title
        LIMIT 10`,
      [testRunIds],
    );
  }

  /** The owner's projects, those with the newest runs first. */
  findActiveProjects(ownerId: string, limit: number): Promise<ActiveProject[]> {
    return this.dataSource.query(
      `SELECT p.id, p.name,
              GREATEST(
                (SELECT MAX(created_at) FROM test_runs WHERE project_id = p.id),
                (SELECT MAX(created_at) FROM performance_runs WHERE project_id = p.id)
              ) AS "lastRunAt"
         FROM projects p
        WHERE p.owner_id = $1 AND p.status = 'ACTIVE'
        ORDER BY "lastRunAt" DESC NULLS LAST, p.created_at DESC
        LIMIT $2`,
      [ownerId, limit],
    );
  }

  findRecentRuns(ownerId: string, limit: number): Promise<RecentRun[]> {
    const from = (kind: RecentRun['kind'], table: string) =>
      `SELECT '${kind}' AS kind, run.id, p.id AS "projectId", p.name AS "projectName",
              run.config_json ->> 'environmentName' AS "environmentName",
              run.status::text AS status, run.created_at AS "createdAt"
         FROM ${table} run JOIN projects p ON p.id = run.project_id
        WHERE p.owner_id = $1 AND p.status = 'ACTIVE'`;
    return this.dataSource.query(
      `${from('TEST', 'test_runs')} UNION ALL ${from('PERFORMANCE', 'performance_runs')}
       ORDER BY "createdAt" DESC, id LIMIT $2`,
      [ownerId, limit],
    );
  }
}
