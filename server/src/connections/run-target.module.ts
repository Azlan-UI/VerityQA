import { Module } from '@nestjs/common';
import { CredentialsModule } from './credentials.module';
import { RunTargetService } from './run-target.service';

/** Apart from ConnectionsModule, so the worker can use it. */
@Module({
  imports: [CredentialsModule],
  providers: [RunTargetService],
  exports: [RunTargetService],
})
export class RunTargetModule {}
