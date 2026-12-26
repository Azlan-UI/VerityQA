import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ArtifactsModule } from '../artifacts/artifacts.module';
import { AuditModule } from '../audit/audit.module';
import { HealthModule } from '../common/health/health.module';
import { HttpModule } from '../common/http/http.module';
import { Project } from '../database/entities/project.entity';
import { User } from '../database/entities/user.entity';
import { JobsModule } from '../jobs/jobs.module';
import { OllamaModule } from '../ollama/ollama.module';
import { ProjectsModule } from '../projects/projects.module';
import { AdminAccountsService } from './admin-accounts.service';
import { AdminSystemService } from './admin-system.service';
import { AdminController } from './admin.controller';

@Module({
  imports: [
    TypeOrmModule.forFeature([Project, User]),
    ArtifactsModule,
    AuditModule,
    HealthModule,
    HttpModule,
    JobsModule.forDiscovery(),
    JobsModule.forPlanning(),
    JobsModule.forTestRuns(),
    JobsModule.forPerformance(),
    JobsModule.forAnalysis(),
    OllamaModule,
    ProjectsModule,
  ],
  controllers: [AdminController],
  providers: [AdminAccountsService, AdminSystemService],
})
export class AdminModule {}
