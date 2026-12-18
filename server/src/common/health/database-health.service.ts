import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface DatabaseReadiness {
  ready: boolean;
  database: string;
  host: string;
  port: number;
  error?: string;
}

@Injectable()
export class DatabaseHealthService {
  constructor(private readonly dataSource: DataSource) {}

  async getReadiness(): Promise<DatabaseReadiness> {
    const opts = this.dataSource.options;
    const host = 'host' in opts ? String(opts.host) : 'unknown';
    const port = 'port' in opts ? Number(opts.port) : 0;
    const database = 'database' in opts ? String(opts.database) : 'unknown';

    if (!this.dataSource.isInitialized) {
      return { ready: false, host, port, database, error: 'not_initialized' };
    }

    try {
      await this.dataSource.query('SELECT 1');
      return { ready: true, host, port, database };
    } catch (error) {
      const message = error instanceof Error ? error.message : 'query_failed';
      return { ready: false, host, port, database, error: message };
    }
  }
}
