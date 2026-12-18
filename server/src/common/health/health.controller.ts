import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseHealthService } from './database-health.service';
import { Public } from '../../auth/decorators/public.decorator';

@Controller('health')
export class HealthController {
  constructor(private readonly databaseHealth: DatabaseHealthService) {}

  @Public()
  @Get('db')
  async getDatabaseHealth(): Promise<{
    status: 'ok';
    database: { ready: boolean };
  }> {
    const readiness = await this.databaseHealth.getReadiness();
    if (!readiness.ready) {
      throw new ServiceUnavailableException({
        status: 'error',
        database: {
          ready: false,
          host: readiness.host,
          port: readiness.port,
          database: readiness.database,
        },
      });
    }
    return { status: 'ok', database: { ready: true } };
  }
}
