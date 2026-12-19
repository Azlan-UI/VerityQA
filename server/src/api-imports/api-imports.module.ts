import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { ConnectionsModule } from '../connections/connections.module';
import { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { ProjectsModule } from '../projects/projects.module';
import { ApiImportsController } from './api-imports.controller';
import { ApiImportsService } from './api-imports.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApiEndpoint]),
    AuditModule,
    ConnectionsModule,
    ProjectsModule,
  ],
  controllers: [ApiImportsController],
  providers: [ApiImportsService],
  exports: [ApiImportsService],
})
export class ApiImportsModule {}
