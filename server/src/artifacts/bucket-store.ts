import type { ConfigService } from '@nestjs/config';
import { AwsClient } from 'aws4fetch';
import { Readable } from 'node:stream';
import type { ReadableStream } from 'node:stream/web';
import { ArtifactStore } from './artifact-store';

const TIMEOUT_MS = 30_000;

/**
 * A private bucket with the S3 interface, for an API and a worker that run on
 * different computers. Files still only reach people through the API.
 */
export class BucketStore extends ArtifactStore {
  private readonly client: AwsClient;
  private readonly base: string;

  constructor(config: ConfigService) {
    super();
    const read = (name: string): string => {
      const value = config.get<string>(name);
      if (!value) throw new Error(`Set ${name}, or leave S3_BUCKET empty`);
      return value;
    };
    const endpoint = read('S3_ENDPOINT').replace(/\/+$/, '');
    const url = endpoint.includes('://') ? endpoint : `https://${endpoint}`;
    this.base = `${url}/${encodeURIComponent(read('S3_BUCKET'))}`;
    this.client = new AwsClient({
      accessKeyId: read('S3_ACCESS_KEY_ID'),
      secretAccessKey: read('S3_SECRET_ACCESS_KEY'),
      service: 's3',
      // Such as s3.eu-central-003.backblazeb2.com.
      region:
        config.get<string>('S3_REGION') ||
        /^s3\.([a-z0-9-]+)\./.exec(new URL(url).hostname)?.[1] ||
        'us-east-1',
      retries: 3,
    });
  }

  protected async write(storagePath: string, content: Buffer): Promise<void> {
    const response = await this.send('PUT', storagePath, content);
    await response.body?.cancel();
    if (!response.ok) throw this.problem('PUT', response);
  }

  async read(storagePath: string): Promise<Readable | null> {
    const response = await this.send('GET', storagePath);
    if (response.ok && response.body) {
      return Readable.fromWeb(response.body as ReadableStream);
    }
    await response.body?.cancel();
    if (response.status === 404) return null;
    throw this.problem('GET', response);
  }

  async remove(storagePath: string): Promise<void> {
    const response = await this.send('DELETE', storagePath);
    await response.body?.cancel();
    if (!response.ok && response.status !== 404) {
      throw this.problem('DELETE', response);
    }
  }

  private send(
    method: string,
    storagePath: string,
    content?: Buffer,
  ): Promise<Response> {
    const segments = storagePath.split('/');
    if (segments.some((name) => !/^[\w-][\w.-]*$/.test(name))) {
      throw new Error('The path is outside the artifact folder');
    }
    return this.client.fetch(`${this.base}/${storagePath}`, {
      method,
      body: content && new Uint8Array(content),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  }

  private problem(method: string, { status }: Response): Error {
    return new Error(`The evidence storage answered ${method} with ${status}`);
  }
}
