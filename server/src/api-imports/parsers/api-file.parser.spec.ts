import { parseApiFile } from './api-file.parser';
import { ImportFileError, type ImportTarget } from './parsed-import';

const target: ImportTarget = {
  allowedHosts: ['api.example.com'],
  baseUrls: ['https://api.example.com/v1'],
};
const parse = (file: unknown, to = target) =>
  parseApiFile(
    Buffer.from(typeof file === 'string' ? file : JSON.stringify(file)),
    to,
  );

const collection = (item: unknown[], extra: object = {}) => ({
  info: {
    name: 'Shop',
    schema:
      'https://schema.getpostman.com/json/collection/v2.1.0/collection.json',
  },
  item,
  ...extra,
});
const request = (url: string, extra: object = {}, itemExtra: object = {}) => ({
  name: 'A request',
  request: { method: 'GET', url, ...extra },
  ...itemExtra,
});
const openapi = (paths: object, extra: object = {}) => ({
  openapi: '3.1.0',
  info: { title: 'Shop API', version: '1' },
  paths,
  ...extra,
});

const YAML = `
openapi: 3.0.3
info: { title: Shop API, version: "1.0" }
servers:
  - url: https://{region}.example.com/v1
    variables: { region: { default: eu } }
security: [{ session: [] }]
paths:
  /users/{userId}:
    parameters:
      - { name: userId, in: path, required: true, schema: { type: string } }
    get:
      summary: Get a user
      parameters:
        - $ref: '#/components/parameters/Expand'
      responses:
        "200":
          description: Found
          content:
            application/json:
              schema: { $ref: '#/components/schemas/User' }
    head: { responses: {} }
  /login:
    post:
      operationId: login
      security: []
      requestBody:
        required: true
        content:
          text/plain: {}
          application/json:
            schema:
              type: object
              properties:
                password: { type: string, example: hunter2, minLength: 8 }
            example: { email: a@example.com, password: hunter2 }
      responses: { default: { description: Any } }
components:
  securitySchemes: { session: { type: http, scheme: bearer } }
  parameters:
    Expand: { name: expand, in: query, schema: { type: boolean } }
  schemas:
    User:
      type: object
      properties:
        manager: { $ref: '#/components/schemas/User' }
        external: { $ref: 'https://evil.example.net/schema.json' }
`;

describe('parseApiFile', () => {
  describe('OpenAPI', () => {
    it('reads a YAML document', () => {
      const result = parse(YAML);
      expect(result.title).toBe('Shop API');
      expect(result.skipped).toEqual([
        expect.objectContaining({ name: 'HEAD /users/{userId}' }),
      ]);
      const [user, login] = result.endpoints;
      expect(user).toMatchObject({
        method: 'GET',
        path: '/users/{userId}',
        summary: 'Get a user',
        authType: 'bearer',
        source: 'OPENAPI',
      });
      expect(user.parametersJson.map(({ name }) => name)).toEqual([
        'userId',
        'expand',
      ]);
      expect(login).toMatchObject({
        summary: 'login',
        authType: null,
        requestSchemaJson: { contentType: 'application/json', required: true },
      });
    });

    it('keeps recursive and external references as pointers', () => {
      const [user] = parse(YAML).endpoints;
      expect(user.responseExamplesJson[0].schema).toEqual({
        type: 'object',
        properties: {
          manager: { $ref: '#/components/schemas/User' },
          external: { $ref: 'https://evil.example.net/schema.json' },
        },
      });
    });

    it('redacts secret examples but keeps their schema', () => {
      const login = parse(YAML).endpoints[1];
      expect(JSON.stringify(login)).not.toContain('hunter2');
      expect(login.requestSchemaJson).toMatchObject({
        schema: { properties: { password: { type: 'string', minLength: 8 } } },
        example: { email: 'a@example.com', password: '[redacted]' },
      });
    });

    it('keeps the server path when no environment includes it', () => {
      const doc = openapi(
        { '/users': { get: {} } },
        { servers: [{ url: '/api/v3/' }] },
      );
      expect(parse(doc).endpoints[0].path).toBe('/api/v3/users');
    });

    it('reads the same endpoints from JSON and an unquoted YAML version', () => {
      const json = parse(openapi({ '/a': { get: { summary: 'A' } } }));
      const yaml = parse(
        'openapi: 3.1\npaths:\n  /a:\n    get:\n      summary: A\n',
      );
      expect(yaml.endpoints).toEqual(json.endpoints);
    });
  });

  describe('Postman', () => {
    it('reads nested folders, inherited auth and path variables', () => {
      const result = parse(
        collection(
          [
            {
              name: 'Users',
              item: [
                request(
                  '{{baseUrl}}/users/:userId/orders/{{orderId}}?page=2&token=abc',
                ),
              ],
            },
          ],
          {
            auth: {
              type: 'bearer',
              bearer: [{ key: 'token', value: 's3cr3t' }],
            },
          },
        ),
      );
      expect(result.endpoints).toHaveLength(1);
      const [endpoint] = result.endpoints;
      expect(endpoint).toMatchObject({
        path: '/users/{userId}/orders/{orderId}',
        authType: 'bearer',
        hasScripts: false,
        source: 'POSTMAN',
      });
      expect(
        endpoint.parametersJson.map((p) => [p.in, p.name, p.example]),
      ).toEqual([
        ['path', 'userId', undefined],
        ['path', 'orderId', undefined],
        ['query', 'page', '2'],
        ['query', 'token', '[redacted]'],
      ]);
      expect(JSON.stringify(result)).not.toContain('s3cr3t');
    });

    it('removes the environment prefix and resolves collection variables', () => {
      const paths = parse(
        collection(
          [
            request('https://api.example.com/v1/users'),
            request('{{base}}/orders'),
            request('http://localhost:3000/v1/local'),
          ],
          { variable: [{ key: 'base', value: 'https://api.example.com/v1/' }] },
        ),
      ).endpoints.map(({ path }) => path);
      expect(paths).toEqual(['/users', '/orders', '/v1/local']);
    });

    it('skips other hosts and unsupported methods with a reason', () => {
      const result = parse(
        collection([
          request('https://payments.example.net/charge'),
          request('{{baseUrl}}/ping', { method: 'OPTIONS' }),
          request('{{baseUrl}}/ok'),
        ]),
      );
      expect(result.endpoints.map(({ path }) => path)).toEqual(['/ok']);
      expect(result.skipped.map(({ reason }) => reason)).toEqual([
        "payments.example.net is not in this connection's allowed hosts",
        'This HTTP method is not supported',
      ]);
    });

    it('combines requests for the same endpoint', () => {
      const body = (raw: string) => ({
        method: 'POST',
        body: { mode: 'raw', raw },
      });
      const response = (code: number, text: string) => ({
        response: [{ name: `${code}`, code, body: text }],
      });
      const { endpoints } = parse(
        collection([
          request(
            '{{u}}/login',
            body('{"id": {{id}}, "password": "hunter2"}'),
            response(200, '{"accessToken":"abc","ok":true}'),
          ),
          request('{{u}}/login', body('password=hunter2'), response(401, '')),
        ]),
      );
      expect(endpoints).toHaveLength(1);
      expect(endpoints[0].requestSchemaJson).toEqual({
        contentType: 'application/json',
        example: { id: '{{id}}', password: '[redacted]' },
      });
      expect(endpoints[0].responseExamplesJson).toMatchObject([
        { status: '200', example: { accessToken: '[redacted]', ok: true } },
        { status: '401' },
      ]);
      expect(JSON.stringify(endpoints)).not.toContain('hunter2');
    });

    it('flags inherited scripts without running them', () => {
      const result = parse(
        collection([request('{{u}}/a')], {
          event: [
            {
              listen: 'prerequest',
              script: { exec: ['globalThis.__ran = true'] },
            },
          ],
        }),
      );
      expect(result.endpoints[0].hasScripts).toBe(true);
      expect('__ran' in globalThis).toBe(false);
    });
  });

  it.each([
    ['empty', '', 'Postman collection or OpenAPI'],
    ['broken JSON', '{"openapi": "3.0.0",', 'not valid JSON or YAML'],
    ['broken YAML', 'openapi: 3.0.0\npaths: {a: [', 'not valid JSON or YAML'],
    ['binary', '\u0000\u0001PK', ''],
    ['an unrelated object', { hello: 'world' }, 'not a Postman collection'],
    ['Swagger 2.0', { swagger: '2.0', paths: {} }, 'Swagger 2.0'],
    ['Postman v1', { requests: [], order: [] }, 'Collection v1'],
    ['no paths', { openapi: '3.0.0' }, 'no paths'],
    ['no operations', openapi({ '/a': {} }), 'no endpoints'],
    ['a wrong paths type', openapi([] as object), 'no paths'],
    ['no items', { ...collection([]), item: 'x' }, 'no requests'],
    ['only other hosts', collection([request('https://x.test/a')]), 'x.test'],
  ])('rejects %s', (_name, file, message) => {
    expect(() => parse(file)).toThrow(ImportFileError);
    expect(() => parse(file)).toThrow(message);
  });

  it('survives hostile input', () => {
    // Expands to billions of nodes if aliases are followed without a limit.
    const bomb = ['a: &a [x,x,x,x,x,x,x,x,x]'];
    for (const [i, name] of [...'bcdefghij'].entries()) {
      const previous = 'abcdefghij'[i];
      bomb.push(`${name}: &${name} [${Array(9).fill(`*${previous}`).join()}]`);
    }
    expect(() => parse(bomb.join('\n'))).toThrow(ImportFileError);

    const nested = `${'{"a":'.repeat(20_000)}1${'}'.repeat(20_000)}`;
    const deep = parse(
      `{"openapi":"3.0.0","paths":{"/a":{"get":{"requestBody":{"content":{"application/json":{"example":${nested}}}}}}}}`,
    );
    expect(JSON.stringify(deep).length).toBeLessThan(5000);

    const polluted = parse(
      '{"openapi":"3.0.0","paths":{"/a\\u0000":{"get":{"summary":"x\\u0000\\ud800","requestBody":{"content":{"application/json":{"example":{"__proto__":{"admin":true}}}}}}}}}',
    );
    expect(polluted.endpoints[0]).toMatchObject({ path: '/a', summary: 'x�' });
    expect(({} as { admin?: boolean }).admin).toBeUndefined();

    const many = Object.fromEntries(
      Array.from({ length: 1001 }, (_, i) => [`/p${i}`, { get: {} }]),
    );
    expect(() => parse(openapi(many))).toThrow('more than 1000 endpoints');
  });
});
