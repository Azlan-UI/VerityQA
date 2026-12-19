import { Module } from '@nestjs/common';
import { TargetConnector } from './guarded-proxy';
import { HostResolver } from './host-resolver';
import { OwnershipCheck } from './ownership-check';
import { TargetGuardService } from './target-guard.service';

@Module({
  providers: [
    HostResolver,
    OwnershipCheck,
    TargetConnector,
    TargetGuardService,
  ],
  exports: [OwnershipCheck, TargetConnector, TargetGuardService],
})
export class TargetSafetyModule {}
