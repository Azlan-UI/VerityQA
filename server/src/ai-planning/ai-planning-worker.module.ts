import { Module } from '@nestjs/common';
import { EvidenceModule } from '../evidence/evidence.module';
import { JobsModule } from '../jobs/jobs.module';
import { OllamaClient } from './ollama.client';
import { PlanningRecorder } from './planning-recorder.service';
import { PlanningProcessor } from './planning.processor';
import { TestPlanner } from './test-planner.service';

/** The half of planning that asks the model. Import it in the worker only. */
@Module({
  imports: [JobsModule.forPlanning(), EvidenceModule],
  providers: [OllamaClient, PlanningProcessor, PlanningRecorder, TestPlanner],
})
export class AiPlanningWorkerModule {}
