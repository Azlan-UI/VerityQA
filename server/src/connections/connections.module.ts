import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditModule } from '../audit/audit.module';
import { TargetSafetyModule } from '../common/target-safety/target-safety.module';
import { ApplicationConnection } from '../database/entities/application-connection.entity';
import { ProjectsModule } from '../projects/projects.module';
import { ConnectionsController } from './connections.controller';
import { ConnectionsService } from './connections.service';
import { CredentialsCipher } from './credentials-cipher';

@Module({
  imports: [
    TypeOrmModule.forFeature([ApplicationConnection]),
    AuditModule,
    ProjectsModule,
    TargetSafetyModule,
  ],
  controllers: [ConnectionsController],
  providers: [ConnectionsService, CredentialsCipher],
  exports: [ConnectionsService],
})
export class ConnectionsModule {}
