import { createServer, type IncomingMessage } from 'node:http';
import type { AddressInfo } from 'node:net';
import { ACCOUNT, TOKEN } from './demo-shop';

/** An API that gets slower when many requests arrive together. */
export interface LoadTarget {
  port: number;
  /** When each request arrived, by path. */
  hits: { path: string; at: number }[];
  /** What the ownership file contains; null means it is missing. */
  ownershipFile: string | null;
  /** /api/search becomes slow when more requests than this are active. */
  capacity: number;
  /** How long /api/search takes when it is not overloaded. */
  searchMs: number;
  close: () => Promise<void>;
}

async function readBody(req: IncomingMessage): Promise<string> {
  let body = '';
  for await (const chunk of req) body += String(chunk);
  return body;
}

export async function startLoadTarget(): Promise<LoadTarget> {
  let active = 0;
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url ?? '/', 'http://shop.example.com');
    target.hits.push({ path: pathname, at: Date.now() });
    const send = (status: number, body: object | string, headers = {}) => {
      const isText = typeof body === 'string';
      res.writeHead(status, {
        'content-type': isText ? 'text/plain' : 'application/json',
        ...headers,
      });
      res.end(isText ? body : JSON.stringify(body));
    };
    const signedIn = req.headers.authorization === `Bearer ${TOKEN}`;
    void readBody(req).then((body) => {
      switch (pathname) {
        case '/.well-known/verityqa.txt':
          return target.ownershipFile === null
            ? send(404, 'Not found')
            : send(200, target.ownershipFile);
        case '/api/login': {
          const { email, password } = JSON.parse(body) as Record<
            string,
            string
          >;
          return email === ACCOUNT.username && password === ACCOUNT.password
            ? send(200, { data: { accessToken: TOKEN } })
            : send(401, { error: 'Wrong email or password' });
        }
        case '/api/items/7':
          return signedIn ? send(200, { id: 7 }) : send(401, {});
        case '/api/search': {
          active += 1;
          const delay = active > target.capacity ? 1500 : target.searchMs;
          setTimeout(() => {
            active -= 1;
            send(200, { found: [] });
          }, delay);
          return undefined;
        }
        case '/api/away':
          return send(302, '', {
            location: 'http://169.254.169.254/latest/meta-data',
          });
        case '/api/broken':
          return send(500, { error: 'Broken' });
        default:
          return send(404, {});
      }
    });
  });
  const target: LoadTarget = {
    port: 0,
    hits: [],
    ownershipFile: null,
    capacity: Infinity,
    searchMs: 20,
    close: async () => {
      server.closeAllConnections();
      await new Promise((resolve) => server.close(resolve));
    },
  };
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  target.port = (server.address() as AddressInfo).port;
  return target;
}
