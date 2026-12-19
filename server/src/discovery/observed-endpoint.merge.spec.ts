import type { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import { HttpMethod } from '../database/entities/api-endpoint.enums';
import type { ObservedEndpoint } from './crawl/observed-endpoints';
import { describeObserved, findKnown } from './observed-endpoint.merge';

const observed = (samplePath: string, path = samplePath): ObservedEndpoint => ({
  method: HttpMethod.GET,
  path,
  samplePath,
  authType: null,
  requestContentType: null,
  queryNames: new Set(['q']),
  responses: new Map([[200, 'application/json']]),
});
const known = (path: string, method = HttpMethod.GET) => ({ method, path });

describe('findKnown', () => {
  it('prefers the exact path over a template that also fits', () => {
    const endpoints = [known('/users/{name}'), known('/users/me')];
    expect(findKnown(endpoints, observed('/users/me'))).toBe(endpoints[1]);
    expect(findKnown(endpoints, observed('/users/bob'))).toBe(endpoints[0]);
    expect(findKnown(endpoints, observed('/users/7', '/users/{id}'))).toBe(
      endpoints[0],
    );
  });

  it('does not match other methods, depths or similar characters', () => {
    const endpoints = [
      known('/users/{id}', HttpMethod.POST),
      known('/files/{name}.json'),
    ];
    expect(findKnown(endpoints, observed('/users/bob'))).toBeUndefined();
    expect(findKnown(endpoints, observed('/files/a/b.json'))).toBeUndefined();
    expect(findKnown(endpoints, observed('/files/axjson'))).toBeUndefined();
  });
});

describe('describeObserved', () => {
  it('gives each path parameter its own name', () => {
    const result = describeObserved(observed('/a/1/b/2', '/a/{id}/b/{id}'));
    expect(result.path).toBe('/a/{id}/b/{id2}');
    expect(result.parametersJson.map(({ name }) => name)).toEqual([
      'id',
      'id2',
      'q',
    ]);
  });

  it('adds to what earlier runs saw', () => {
    const current = {
      ...describeObserved(observed('/a')),
      authType: 'bearer',
      responseExamplesJson: [{ status: '404', contentType: null }],
    } as ApiEndpoint;
    const result = describeObserved(observed('/a'), current);
    expect(result.authType).toBe('bearer');
    expect(result.parametersJson).toHaveLength(1);
    expect(result.responseExamplesJson.map(({ status }) => status)).toEqual([
      '404',
      '200',
    ]);
  });
});
