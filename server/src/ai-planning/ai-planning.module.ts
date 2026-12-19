import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { PlanningRun } from '../database/entities/planning-run.entity';
import { EvidenceModule } from '../evidence/evidence.module';
import { JobsModule } from '../jobs/jobs.module';
import { ProjectsModule } from '../projects/projects.module';
import { AiPlanningController } from './ai-planning.controller';
import { AiPlanningService } from './ai-planning.service';
import { OllamaModule } from '../ollama/ollama.module';

/** The API half of planning. It checks the model's status, but never asks it. */
@Module({
  imports: [
    TypeOrmModule.forFeature([PlanningRun]),
    JobsModule.forPlanning(),
    AuditModule,
    EvidenceModule,
    OllamaModule,
    ProjectsModule,
  ],
  controllers: [AiPlanningController],
  providers: [AiPlanningService],
})
export class AiPlanningModule {}
