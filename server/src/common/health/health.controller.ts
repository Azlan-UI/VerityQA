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
      // Connection details stay in the server log; the public endpoint only
      // reports readiness.
      throw new ServiceUnavailableException({
        status: 'error',
        database: { ready: false },
      });
    }
    return { status: 'ok', database: { ready: true } };
  }
}
