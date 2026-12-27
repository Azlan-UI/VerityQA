import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ArtifactStore, FolderStore } from './artifact-store';
import { BucketStore } from './bucket-store';
import { EvidenceFiles } from './evidence-files';

@Module({
  imports: [ConfigModule],
  providers: [
    {
      provide: ArtifactStore,
      inject: [ConfigService],
      useFactory: (config: ConfigService): ArtifactStore =>
        config.get<string>('S3_BUCKET')
          ? new BucketStore(config)
          : new FolderStore(config),
    },
    EvidenceFiles,
  ],
  exports: [ArtifactStore, EvidenceFiles],
})
export class ArtifactsModule {}
