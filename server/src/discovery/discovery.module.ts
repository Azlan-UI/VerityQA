import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { ConnectionsModule } from '../connections/connections.module';
import { DiscoveredPage } from '../database/entities/discovered-page.entity';
import { DiscoveryRun } from '../database/entities/discovery-run.entity';
import { JobsModule } from '../jobs/jobs.module';
import { ProjectsModule } from '../projects/projects.module';
import { DiscoveryController } from './discovery.controller';
import { DiscoveryService } from './discovery.service';

/** The API half of discovery: it queues runs and reads results. */
@Module({
  imports: [
    TypeOrmModule.forFeature([DiscoveredPage, DiscoveryRun]),
    JobsModule.forDiscovery(),
    AuditModule,
    ConnectionsModule,
    ProjectsModule,
  ],
  controllers: [DiscoveryController],
  providers: [DiscoveryService],
  exports: [DiscoveryService],
})
export class DiscoveryModule {}
