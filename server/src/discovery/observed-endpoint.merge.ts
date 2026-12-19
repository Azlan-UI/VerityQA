import { endpointKey } from '../common/endpoint-path';
import type {
  ApiEndpoint,
  ApiParameter,
  ApiResponseExample,
} from '../database/entities/api-endpoint.entity';
import { ApiEndpointSource } from '../database/entities/api-endpoint.enums';
import type { ObservedEndpoint } from './crawl/observed-endpoints';

type Known = Pick<ApiEndpoint, 'method' | 'path'>;

/**
 * Finds the stored endpoint that an observed call belongs to. A stored
 * /users/{name} also covers a call to /users/alice.
 */
export function findKnown<T extends Known>(
  known: T[],
  observed: ObservedEndpoint,
): T | undefined {
  const key = endpointKey(observed);
  return (
    known.find((endpoint) => endpointKey(endpoint) === key) ??
    known.find(
      (endpoint) =>
        endpoint.method === observed.method &&
        endpoint.path.includes('{') &&
        matches(endpoint.path, observed.samplePath),
    )
  );
}

function matches(template: string, path: string): boolean {
  const pattern = template
    .split(/\{[^{}]*\}/)
    .map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
    .join('[^/]+');
  return new RegExp(`^${pattern}$`).test(path);
}

/** The details to store for an endpoint that only discovery has seen. */
export function describeObserved(
  observed: ObservedEndpoint,
  current?: ApiEndpoint,
): Pick<
  ApiEndpoint,
  | 'method'
  | 'path'
  | 'summary'
  | 'authType'
  | 'parametersJson'
  | 'requestSchemaJson'
  | 'responseExamplesJson'
  | 'hasScripts'
  | 'source'
> {
  const parameters = new Map<string, ApiParameter>();
  const addParameter = (item: ApiParameter) => {
    const key = `${item.in}:${item.name}`;
    if (!parameters.has(key)) parameters.set(key, item);
  };
  current?.parametersJson.forEach(addParameter);
  const path = current?.path ?? numberParameters(observed.path);
  for (const [, name] of path.matchAll(/\{([^{}]+)\}/g)) {
    addParameter({ in: 'path', name, required: true });
  }
  for (const name of observed.queryNames) {
    // One crawl cannot show whether a parameter is required.
    addParameter({ in: 'query', name, required: false });
  }

  const responses = new Map<string, ApiResponseExample>(
    current?.responseExamplesJson.map((item) => [item.status, item]),
  );
  for (const [status, contentType] of observed.responses) {
    responses.set(String(status), { status: String(status), contentType });
  }

  return {
    method: observed.method,
    path,
    summary: current?.summary ?? null,
    authType: observed.authType ?? current?.authType ?? null,
    parametersJson: [...parameters.values()],
    requestSchemaJson: observed.requestContentType
      ? { contentType: observed.requestContentType }
      : (current?.requestSchemaJson ?? null),
    responseExamplesJson: [...responses.values()].slice(0, 20),
    hasScripts: false,
    source: ApiEndpointSource.OBSERVED,
  };
}

/** /a/{id}/b/{id} -> /a/{id}/b/{id2}, because names must be unique. */
function numberParameters(path: string): string {
  let count = 0;
  return path.replace(/\{id\}/g, () => {
    count += 1;
    return count === 1 ? '{id}' : `{id${count}}`;
  });
}
