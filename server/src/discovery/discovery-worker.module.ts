import { Module } from '@nestjs/common';
import { TargetSafetyModule } from '../common/target-safety/target-safety.module';
import { JobsModule } from '../jobs/jobs.module';
import { TargetConnector } from './crawl/guarded-proxy';
import { SiteCrawler } from './crawl/site-crawler';
import { DiscoveryRecorder } from './discovery-recorder.service';
import { DiscoveryProcessor } from './discovery.processor';

/** The crawling half of discovery. Import it in the worker only. */
@Module({
  imports: [JobsModule.forDiscovery(), TargetSafetyModule],
  providers: [
    DiscoveryProcessor,
    DiscoveryRecorder,
    SiteCrawler,
    TargetConnector,
  ],
})
export class DiscoveryWorkerModule {}
