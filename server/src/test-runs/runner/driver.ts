import type {
  TestAssertion,
  TestStep,
} from '../../database/entities/test-case.entity';
import type { CheckOutcome } from '../../database/entities/test-result.entity';
import type { EvidenceKind } from '../../database/entities/test-run.enums';
import type { Redactor } from './redactor';

export interface EvidenceFile {
  kind: EvidenceKind;
  content: Buffer;
}

export interface RunTarget {
  baseUrl: string;
  allowedHosts: string[];
}

export interface DriverContext {
  target: RunTarget;
  /** The proxy that every request has to go through. */
  proxyUrl: string;
  /** Why the proxy refused a host, if it did. */
  blockedHosts: ReadonlyMap<string, string>;
  redactor: Redactor;
  /** Whether a text contains the test account's password. */
  hasPassword: (text: string) => boolean;
  log: (line: string) => void;
}

/** Carries out one test in a browser or with plain requests. */
export interface TestDriver {
  /** Returns what happened, without secrets. Throws if it could not. */
  step(step: TestStep, info: StepInfo): Promise<string | null>;
  check(assertion: TestAssertion): Promise<CheckOutcome>;
  /** Collects what is left as evidence. */
  collect(passed: boolean): Promise<EvidenceFile[]>;
  close(): Promise<void>;
}

export interface StepInfo {
  /** The step uses the test account. */
  secret: boolean;
  /** A later step uses the test account. */
  secretAhead: boolean;
}
