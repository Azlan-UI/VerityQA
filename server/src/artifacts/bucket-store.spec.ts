import { ConfigService } from '@nestjs/config';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { buffer } from 'node:stream/consumers';
import { BucketStore } from './bucket-store';

describe('BucketStore', () => {
  const files = new Map<string, Buffer>();
  const signatures: string[] = [];
  let server: Server;
  let store: BucketStore;
  let isBroken = false;

  beforeAll(async () => {
    server = createServer((req, res) => {
      void buffer(req).then((body) => {
        signatures.push(req.headers.authorization ?? '');
        const path = req.url ?? '';
        if (isBroken) res.writeHead(403).end();
        else if (req.method === 'PUT') {
          files.set(path, body);
          res.end();
        } else if (req.method === 'DELETE') {
          files.delete(path);
          res.writeHead(204).end();
        } else {
          const file = files.get(path);
          res.writeHead(file ? 200 : 404).end(file);
        }
      });
    });
    await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
    const { port } = server.address() as AddressInfo;
    store = new BucketStore(
      new ConfigService({
        S3_ENDPOINT: `http://127.0.0.1:${port}/`,
        S3_BUCKET: 'evidence',
        S3_REGION: 'eu-central-003',
        S3_ACCESS_KEY_ID: 'key-id',
        S3_SECRET_ACCESS_KEY: 'very-secret',
      }),
    );
  });

  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });

  it('stores, reads and deletes a file with signed requests', async () => {
    const content = Buffer.from([0, 255, 10, 13, 128]);
    const file = await store.save('run-1', 'png', content);
    expect(file).toMatchObject({ sizeBytes: 5 });
    expect([...files.keys()]).toEqual([`/evidence/${file.storagePath}`]);
    expect(await buffer((await store.read(file.storagePath))!)).toEqual(
      content,
    );
    await store.remove(file.storagePath);
    expect(await store.read(file.storagePath)).toBeNull();
    for (const value of signatures) {
      expect(value).toMatch(
        /^AWS4-HMAC-SHA256 Credential=key-id\/\d{8}\/eu-central-003\/s3\//,
      );
      expect(value).not.toContain('very-secret');
    }
  });

  it('stays inside its bucket and reports a refusal', async () => {
    await expect(store.read('../other/file.txt')).rejects.toThrow('outside');
    await expect(store.read('run//file.txt')).rejects.toThrow('outside');
    isBroken = true;
    await expect(store.read('run/file.txt')).rejects.toThrow('403');
    await expect(store.save('run', 'txt', Buffer.from('x'))).rejects.toThrow(
      '403',
    );
  });

  it('needs every setting', () => {
    expect(
      () => new BucketStore(new ConfigService({ S3_BUCKET: 'evidence' })),
    ).toThrow('Set S3_ENDPOINT');
  });
});
