import { Module } from '@nestjs/common';
import { HostResolver } from './host-resolver';
import { TargetGuardService } from './target-guard.service';

@Module({
  providers: [HostResolver, TargetGuardService],
  exports: [TargetGuardService],
})
export class TargetSafetyModule {}
