import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { type ChildProcess, execFile, spawn } from 'node:child_process';
import { once } from 'node:events';
import { createWriteStream } from 'node:fs';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { pipeline } from 'node:stream/promises';
import { promisify } from 'node:util';
import { createGzip } from 'node:zlib';
import {
  GuardedProxy,
  TargetConnector,
} from '../common/target-safety/guarded-proxy';
import { TargetGuardService } from '../common/target-safety/target-guard.service';
import { targetHostname } from '../common/target-safety/target-url';
import type { TestCredentials } from '../connections/credentials-cipher';
import type {
  PerformanceResults,
  PerformanceRun,
} from '../database/entities/performance-run.entity';
import { planStages, totalSeconds } from './load-plan';
import { LoadProblem } from './load-problem';
import { LoadRecorder } from './load-recorder';
import { buildScriptConfig, LOAD_SCRIPT, SIGN_IN_FAILED } from './load-script';
import { PERFORMANCE_LIMITS } from './performance-limits';

const WATCH_MS = 1000;
/** Saving progress more often would only keep the database busy. */
const WATCHES_PER_PROGRESS = 3;
/** For starting up, signing in and the last requests. */
const SPARE_MS = 60_000;
const K6_ARGUMENTS = [
  'run',
  '--quiet',
  '--no-color',
  '--no-usage-report',
  '--summary-mode=disabled',
  '--log-output=stderr',
  '--out=json=-',
  'load.js',
];

export interface LoadOutcome {
  results: PerformanceResults;
  /** k6's own output, compressed. */
  raw: Buffer;
}

export interface LoadOptions {
  account: TestCredentials | null;
  signal: AbortSignal;
  onProgress: (results: PerformanceResults) => void;
}

/**
 * Runs k6 as a separate process with limited resources. It gets a fixed
 * script, and its only way to the network is the guarded proxy.
 */
@Injectable()
export class K6Runner {
  private readonly logger = new Logger(K6Runner.name);
  private readonly command: string;

  constructor(
    config: ConfigService,
    private readonly guard: TargetGuardService,
    private readonly connector: TargetConnector,
  ) {
    this.command = config.get<string>('K6_PATH') || 'k6';
  }

  async run(run: PerformanceRun, options: LoadOptions): Promise<LoadOutcome> {
    const state: {
      k6: ChildProcess | null;
      stoppedEarly: string | null;
      /** Seconds of load before the run was ended on purpose. */
      endedAt: number | null;
    } = { k6: null, stoppedEarly: null, endedAt: null };
    const stop = (reason: string | null) => {
      state.stoppedEarly ??= reason;
      state.k6?.kill('SIGKILL');
    };
    const onAbort = () => stop(null);

    const folder = await mkdtemp(join(tmpdir(), 'verityqa-k6-'));
    const proxy = await GuardedProxy.start(this.guard, this.connector, {
      allowedHosts: [targetHostname(new URL(run.baseUrl))],
      maxDownloadBytes: PERFORMANCE_LIMITS.maxDownloadBytes,
      readOnly: false,
      onLimit: () => stop('The answers reached the download limit'),
    });
    let watch: NodeJS.Timeout | undefined;
    try {
      const env = isolatedEnv(folder, proxy.url);
      const version = await this.readVersion(env);
      const stages = planStages({ type: run.type, ...run.configJson });
      const planned = totalSeconds(stages);
      const recorder = new LoadRecorder(run.type, run.configJson, stages);
      await writeFile(join(folder, 'load.js'), LOAD_SCRIPT);
      await writeFile(
        join(folder, 'config.json'),
        buildScriptConfig(run.baseUrl, run.configJson, stages),
      );
      const measure = (
        until: number,
        unfinished: boolean,
      ): PerformanceResults => ({
        ...recorder.measure(until, unfinished),
        stoppedEarly: state.stoppedEarly,
        generator: {
          version,
          cpus: PERFORMANCE_LIMITS.cpus,
          memoryMb: PERFORMANCE_LIMITS.memoryMb,
        },
      });

      options.signal.throwIfAborted();
      const k6 = spawn(this.command, K6_ARGUMENTS, {
        cwd: folder,
        env: {
          ...env,
          ...(options.account && {
            VERITYQA_USERNAME: options.account.username,
            VERITYQA_PASSWORD: options.account.password,
          }),
        },
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      });
      state.k6 = k6;
      options.signal.addEventListener('abort', onAbort, { once: true });

      let errors = '';
      k6.stderr.on('data', (chunk: Buffer) => {
        if (errors.length < 10_000) errors += chunk.toString('utf8');
      });
      const rawPath = join(folder, 'raw.json.gz');
      const saved = pipeline(
        readMetrics(k6.stdout, (line) => recorder.add(line)),
        createGzip(),
        createWriteStream(rawPath),
      );

      let watches = 0;
      const deadline = Date.now() + planned * 1000 + SPARE_MS;
      watch = setInterval(() => {
        watches += 1;
        const elapsed = recorder.elapsed();
        const reason = recorder.stopReason();
        if (reason || recorder.isDone()) {
          state.endedAt ??= elapsed;
          stop(reason);
        } else if (Date.now() > deadline) {
          stop('The run took longer than planned');
        } else if (elapsed !== null && watches % WATCHES_PER_PROGRESS === 0) {
          options.onProgress(measure(Math.min(elapsed, planned), false));
        }
      }, WATCH_MS);

      const [closed] = await Promise.all([once(k6, 'close'), saved]);
      clearInterval(watch);
      options.signal.throwIfAborted();

      const refused = [...proxy.blocked.values()].at(0);
      if (refused) throw new LoadProblem(refused);
      const until = Math.min(state.endedAt ?? recorder.elapsed() ?? 0, planned);
      const ended = state.stoppedEarly !== null || state.endedAt !== null;
      const code = closed[0] as number | null;
      if (until === 0 || (code !== 0 && !ended)) {
        throw this.explain(code, errors);
      }
      return { results: measure(until, ended), raw: await readFile(rawPath) };
    } finally {
      clearInterval(watch);
      options.signal.removeEventListener('abort', onAbort);
      stop(null);
      await proxy.close();
      await rm(folder, { recursive: true, force: true, maxRetries: 5 });
    }
  }

  private async readVersion(env: NodeJS.ProcessEnv): Promise<string> {
    try {
      const { stdout } = await promisify(execFile)(this.command, ['version'], {
        env,
        timeout: 30_000,
        windowsHide: true,
      });
      return /v(\d+\.\d+\.\d+)/.exec(stdout)?.[1] ?? 'unknown';
    } catch (error) {
      this.logger.error(`Could not start k6: ${String(error)}`);
      throw new LoadProblem(
        'k6 is not installed where the worker runs. The README explains how to install it.',
      );
    }
  }

  private explain(code: number | null, errors: string): LoadProblem {
    const status = new RegExp(`${SIGN_IN_FAILED} (\\d+)`).exec(errors)?.[1];
    if (status) {
      return new LoadProblem(
        status === '0'
          ? 'The sign-in request got no answer'
          : `The sign-in request answered ${status}`,
      );
    }
    // k6's messages can contain addresses with personal data.
    this.logger.error(`k6 ended with code ${code}`);
    return new LoadProblem('The load generator stopped unexpectedly');
  }
}

/** Passes on the JSON lines, after showing each one to the listener. */
async function* readMetrics(
  stdout: NodeJS.ReadableStream,
  onLine: (line: string) => void,
): AsyncGenerator<string> {
  for await (const line of createInterface({ input: stdout })) {
    if (!line.startsWith('{')) continue;
    onLine(line);
    yield `${line}\n`;
  }
}

/** None of the worker's own settings or secrets reach k6. */
function isolatedEnv(folder: string, proxyUrl: string): NodeJS.ProcessEnv {
  const { PATH, SystemRoot } = process.env;
  return {
    PATH,
    // Windows programs cannot open connections without it.
    ...(SystemRoot && { SystemRoot }),
    HOME: folder,
    USERPROFILE: folder,
    APPDATA: folder,
    LOCALAPPDATA: folder,
    TMPDIR: folder,
    TEMP: folder,
    TMP: folder,
    HTTP_PROXY: proxyUrl,
    HTTPS_PROXY: proxyUrl,
    GOMAXPROCS: String(PERFORMANCE_LIMITS.cpus),
    GOMEMLIMIT: `${PERFORMANCE_LIMITS.memoryMb}MiB`,
    // Extensions would be programs downloaded from the internet.
    K6_AUTO_EXTENSION_RESOLUTION: 'false',
  };
}
