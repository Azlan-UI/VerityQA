import { Module } from '@nestjs/common';
import { ArtifactsModule } from '../artifacts/artifacts.module';
import { TargetSafetyModule } from '../common/target-safety/target-safety.module';
import { RunTargetModule } from '../connections/run-target.module';
import { JobsModule } from '../jobs/jobs.module';
import { K6Runner } from './k6-runner';
import { PerformanceRecorder } from './performance-recorder.service';
import { PerformanceProcessor } from './performance.processor';

/** The half that generates load. Import it in the worker only. */
@Module({
  imports: [
    JobsModule.forPerformance(),
    ArtifactsModule,
    RunTargetModule,
    TargetSafetyModule,
  ],
  providers: [K6Runner, PerformanceProcessor, PerformanceRecorder],
})
export class PerformanceWorkerModule {}
