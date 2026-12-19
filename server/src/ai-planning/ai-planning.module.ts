import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { PlanningRun } from '../database/entities/planning-run.entity';
import { EvidenceModule } from '../evidence/evidence.module';
import { JobsModule } from '../jobs/jobs.module';
import { ProjectsModule } from '../projects/projects.module';
import { AiPlanningController } from './ai-planning.controller';
import { AiPlanningService } from './ai-planning.service';
import { OllamaClient } from './ollama.client';

/** The API half of planning. It checks the model's status, but never asks it. */
@Module({
  imports: [
    TypeOrmModule.forFeature([PlanningRun]),
    JobsModule.forPlanning(),
    AuditModule,
    EvidenceModule,
    ProjectsModule,
  ],
  controllers: [AiPlanningController],
  providers: [AiPlanningService, OllamaClient],
})
export class AiPlanningModule {}
