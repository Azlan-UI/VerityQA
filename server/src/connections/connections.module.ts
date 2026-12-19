import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { TargetSafetyModule } from '../common/target-safety/target-safety.module';
import { ApplicationConnection } from '../database/entities/application-connection.entity';
import { ProjectsModule } from '../projects/projects.module';
import { ConnectionsController } from './connections.controller';
import { ConnectionsService } from './connections.service';
import { CredentialsModule } from './credentials.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApplicationConnection]),
    AuditModule,
    CredentialsModule,
    ProjectsModule,
    TargetSafetyModule,
  ],
  controllers: [ConnectionsController],
  providers: [ConnectionsService],
  exports: [ConnectionsService],
})
export class ConnectionsModule {}
