import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { ArtifactStore, FolderStore } from './artifact-store';
import { BucketStore } from './bucket-store';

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
  ],
  exports: [ArtifactStore],
})
export class ArtifactsModule {}
