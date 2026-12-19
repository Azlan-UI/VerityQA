import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { JobsModule } from '../jobs/jobs.module';
import { OllamaModule } from '../ollama/ollama.module';
import { AnalysisRequests } from './analysis-requests.service';

/** The API half: it queues requests for the AI model's opinion. */
@Module({
  imports: [JobsModule.forAnalysis(), AuditModule, OllamaModule],
  providers: [AnalysisRequests],
  exports: [AnalysisRequests],
})
export class AiAnalysisModule {}
