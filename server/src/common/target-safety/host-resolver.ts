import { Injectable } from '@nestjs/common';
import { lookup } from 'node:dns/promises';

const TIMEOUT_MS = 5000;

/** Wraps DNS so tests can supply addresses without network access. */
@Injectable()
export class HostResolver {
  async resolve(hostname: string): Promise<string[]> {
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error('DNS lookup timed out')),
        TIMEOUT_MS,
      );
    });
    try {
      const records = await Promise.race([
        lookup(hostname, { all: true }),
        timeout,
      ]);
      return records.map((record) => record.address);
    } finally {
      clearTimeout(timer);
    }
  }
}
