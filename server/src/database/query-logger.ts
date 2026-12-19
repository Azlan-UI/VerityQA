import { AdvancedConsoleLogger } from 'typeorm';

/** Logs SQL without its values, which include password hashes and emails. */
export class QueryLogger extends AdvancedConsoleLogger {
  logQuery(query: string): void {
    super.logQuery(query);
  }

  logQueryError(error: string, query: string): void {
    super.logQueryError(error, query);
  }

  logQuerySlow(time: number, query: string): void {
    super.logQuerySlow(time, query);
  }
}
