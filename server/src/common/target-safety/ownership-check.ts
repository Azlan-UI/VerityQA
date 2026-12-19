import { HttpException, Injectable } from '@nestjs/common';
import http from 'node:http';
import { isIP } from 'node:net';
import tls from 'node:tls';
import { TargetConnector } from './guarded-proxy';
import { TargetGuardService } from './target-guard.service';
import { targetHostname } from './target-url';

/** Where the owner of a target puts the environment's token. */
export const OWNERSHIP_PATH = '/.well-known/verityqa.txt';

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 1024;

/** Checks that the target serves the token that only its owner could put there. */
@Injectable()
export class OwnershipCheck {
  constructor(
    private readonly guard: TargetGuardService,
    private readonly connector: TargetConnector,
  ) {}

  /** Why ownership is not proven, or null if it is. */
  async findProblem(
    baseUrl: string,
    allowedHosts: string[],
    token: string,
  ): Promise<string | null> {
    const address = new URL(OWNERSHIP_PATH, baseUrl);
    try {
      const { url, addresses } = await this.guard.assertAllowed(
        address,
        allowedHosts,
      );
      const { status, text } = await this.read(url, addresses);
      // A redirect could lead to a file that somebody else controls.
      if (status !== 200) return `${address.href} answered ${status}, not 200`;
      return text.trim() === token
        ? null
        : `${address.href} does not contain exactly the token`;
    } catch (error) {
      if (error instanceof HttpException) return error.message;
      return `${address.href} could not be reached`;
    }
  }

  private read(
    url: URL,
    addresses: string[],
  ): Promise<{ status: number; text: string }> {
    const secure = url.protocol === 'https:';
    const socket = this.connector.connect(
      addresses,
      Number(url.port) || (secure ? 443 : 80),
    );
    const hostname = targetHostname(url);
    return new Promise<{ status: number; text: string }>((resolve, reject) => {
      socket.on('error', reject);
      const request = http.request({
        path: url.pathname,
        headers: { host: url.host, 'user-agent': 'VerityQA' },
        signal: AbortSignal.timeout(TIMEOUT_MS),
        createConnection: () =>
          secure
            ? tls.connect({
                socket,
                ...(isIP(hostname)
                  ? { host: hostname }
                  : { host: hostname, servername: hostname }),
              })
            : socket,
      });
      request.on('error', reject);
      request.on('response', (response) => {
        const chunks: Buffer[] = [];
        let size = 0;
        const finish = () =>
          resolve({
            status: response.statusCode ?? 0,
            text: Buffer.concat(chunks).toString('utf8'),
          });
        response.on('data', (chunk: Buffer) => {
          chunks.push(chunk);
          size += chunk.length;
          if (size > MAX_BYTES) finish();
        });
        response.on('end', finish);
        response.on('error', reject);
      });
      request.end();
    }).finally(() => socket.destroy());
  }
}
