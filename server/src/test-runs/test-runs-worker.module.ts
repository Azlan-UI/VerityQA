import { Module } from '@nestjs/common';
import { ArtifactCleaner } from '../artifacts/artifact-cleaner';
import { ArtifactsModule } from '../artifacts/artifacts.module';
import { TargetSafetyModule } from '../common/target-safety/target-safety.module';
import { CredentialsModule } from '../connections/credentials.module';
import { JobsModule } from '../jobs/jobs.module';
import { OllamaModule } from '../ollama/ollama.module';
import { AnalysisProcessor } from './analysis.processor';
import { FailureAnalyst } from './failure-analyst';
import { RunRecorder } from './run-recorder.service';
import { TestRunner } from './runner/test-runner';
import { TestRunProcessor } from './test-run.processor';

/** The half that carries out tests. Import it in the worker only. */
@Module({
  imports: [
    JobsModule.forTestRuns(),
    JobsModule.forAnalysis(),
    ArtifactsModule,
    CredentialsModule,
    OllamaModule,
    TargetSafetyModule,
  ],
  providers: [
    AnalysisProcessor,
    ArtifactCleaner,
    FailureAnalyst,
    RunRecorder,
    TestRunner,
    TestRunProcessor,
  ],
})
export class TestRunsWorkerModule {}
