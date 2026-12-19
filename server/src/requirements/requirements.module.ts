import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ApiImportsModule } from '../api-imports/api-imports.module';
import { AuditModule } from '../audit/audit.module';
import { Requirement } from '../database/entities/requirement.entity';
import { DiscoveryModule } from '../discovery/discovery.module';
import { ProjectsModule } from '../projects/projects.module';
import { RequirementsController } from './requirements.controller';
import { RequirementsService } from './requirements.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([Requirement]),
    ApiImportsModule,
    AuditModule,
    DiscoveryModule,
    ProjectsModule,
  ],
  controllers: [RequirementsController],
  providers: [RequirementsService],
  exports: [RequirementsService],
})
export class RequirementsModule {}
