import { Module } from '@nestjs/common';
import { JobsModule } from '../jobs/jobs.module';
import { OllamaModule } from '../ollama/ollama.module';
import { AnalysisProcessor } from './analysis.processor';
import { Analyst } from './analyst';

/** The half that asks the AI model. Import it in the worker only. */
@Module({
  imports: [JobsModule.forAnalysis(), OllamaModule],
  providers: [AnalysisProcessor, Analyst],
})
export class AiAnalysisWorkerModule {}
