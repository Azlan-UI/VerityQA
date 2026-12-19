import {
  ApiEndpointSource,
  HttpMethod,
} from '../../database/entities/api-endpoint.enums';
import { type ParsedEndpoint, updateEndpoint } from './parsed-import';

const endpoint = (extra: Partial<ParsedEndpoint>): ParsedEndpoint => ({
  method: HttpMethod.POST,
  path: '/login',
  summary: null,
  authType: null,
  parametersJson: [],
  requestSchemaJson: null,
  responseExamplesJson: [],
  hasScripts: false,
  source: ApiEndpointSource.POSTMAN,
  ...extra,
});
const schema = { type: 'object' };
const openapi = endpoint({
  summary: 'Sign in',
  authType: 'bearer',
  source: ApiEndpointSource.OPENAPI,
  parametersJson: [{ in: 'query', name: 'Lang', required: true, schema }],
  requestSchemaJson: { contentType: 'application/json', schema },
  responseExamplesJson: [{ status: '200', schema }, { status: '401' }],
});
const postman = endpoint({
  summary: 'Log in',
  hasScripts: true,
  parametersJson: [
    { in: 'query', name: 'lang', required: true, example: 'en' },
  ],
  requestSchemaJson: {
    contentType: 'application/json; charset=utf-8',
    example: { a: 1 },
  },
  responseExamplesJson: [{ status: '200', example: { ok: true } }],
});

describe('updateEndpoint', () => {
  it('keeps OpenAPI schemas however often a collection is imported', () => {
    const once = updateEndpoint(openapi, postman);
    expect(once).toMatchObject({
      summary: 'Log in',
      authType: 'bearer',
      hasScripts: true,
      source: 'OPENAPI',
      parametersJson: [{ schema, example: 'en' }],
      requestSchemaJson: { schema, example: { a: 1 } },
      responseExamplesJson: [
        { status: '200', schema, example: { ok: true } },
        { status: '401' },
      ],
    });
    expect(updateEndpoint(once, postman)).toEqual(once);
  });

  it('refreshes Postman examples on an OpenAPI endpoint', () => {
    const changed = {
      ...postman,
      hasScripts: false,
      responseExamplesJson: [{ status: '200', example: { ok: false } }],
    };
    const result = updateEndpoint(updateEndpoint(openapi, postman), changed);
    expect(result.hasScripts).toBe(false);
    expect(result.responseExamplesJson[0]).toEqual({
      status: '200',
      schema,
      example: { ok: false },
    });
  });

  it('replaces details from the same kind of file', () => {
    const next = endpoint({ source: ApiEndpointSource.OPENAPI });
    expect(updateEndpoint(openapi, next)).toEqual(next);
    expect(updateEndpoint(postman, endpoint({}))).toEqual(endpoint({}));
  });

  it('gives an observed endpoint the source of the file', () => {
    const observed = endpoint({
      source: ApiEndpointSource.OBSERVED,
      responseExamplesJson: [{ status: '500' }],
    });
    const result = updateEndpoint(observed, postman);
    expect(result.source).toBe('POSTMAN');
    expect(result.responseExamplesJson.map(({ status }) => status)).toEqual([
      '200',
      '500',
    ]);
  });

  it('keeps the script warning when an OpenAPI file is imported', () => {
    expect(updateEndpoint(postman, openapi).hasScripts).toBe(true);
  });

  it('keeps a body with a schema over a different content type', () => {
    const form = endpoint({
      requestSchemaJson: { contentType: 'multipart/form-data' },
    });
    expect(updateEndpoint(openapi, form).requestSchemaJson).toEqual(
      openapi.requestSchemaJson,
    );
  });
});
