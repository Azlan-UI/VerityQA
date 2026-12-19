import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ProjectsController } from './projects.controller';
import { ProjectWork } from './project-work';
import { ProjectsService } from './projects.service';
import { Project } from '../database/entities/project.entity';
import { AuditModule } from '../audit/audit.module';

@Module({
  imports: [TypeOrmModule.forFeature([Project]), AuditModule],
  controllers: [ProjectsController],
  providers: [ProjectsService, ProjectWork],
  exports: [ProjectsService, ProjectWork],
})
export class ProjectsModule {}
