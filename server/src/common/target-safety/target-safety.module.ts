import { Module } from '@nestjs/common';
import { TargetConnector } from './guarded-proxy';
import { HostResolver } from './host-resolver';
import { TargetGuardService } from './target-guard.service';

@Module({
  providers: [HostResolver, TargetConnector, TargetGuardService],
  exports: [TargetConnector, TargetGuardService],
})
export class TargetSafetyModule {}
