import { Module } from '@nestjs/common';
import { ArtifactCleaner } from '../artifacts/artifact-cleaner';
import { ArtifactsModule } from '../artifacts/artifacts.module';
import { TargetSafetyModule } from '../common/target-safety/target-safety.module';
import { RunTargetModule } from '../connections/run-target.module';
import { JobsModule } from '../jobs/jobs.module';
import { RunRecorder } from './run-recorder.service';
import { TestRunner } from './runner/test-runner';
import { TestRunProcessor } from './test-run.processor';

/** The half that carries out tests. Import it in the worker only. */
@Module({
  imports: [
    JobsModule.forTestRuns(),
    ArtifactsModule,
    RunTargetModule,
    TargetSafetyModule,
  ],
  providers: [ArtifactCleaner, RunRecorder, TestRunner, TestRunProcessor],
})
export class TestRunsWorkerModule {}
