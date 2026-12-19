import type {
  ApiBody,
  ApiEndpoint,
  ApiParameter,
  ApiResponseExample,
} from '../../database/entities/api-endpoint.entity';
import {
  ApiEndpointSource,
  HttpMethod,
} from '../../database/entities/api-endpoint.enums';
import { cleanText } from './evidence-cleaner';

const MAX_PATH = 1024;
const MAX_RESPONSES = 20;

/** The developer can fix this problem with the file; shown to them as is. */
export class ImportFileError extends Error {}

export type ParsedEndpoint = Pick<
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
>;

export interface SkippedOperation {
  name: string;
  reason: string;
}

export interface ParsedImport {
  source: ApiEndpointSource;
  title: string;
  endpoints: ParsedEndpoint[];
  skipped: SkippedOperation[];
}

/** What the parsers need to know about the connection being imported into. */
export interface ImportTarget {
  allowedHosts: string[];
  baseUrls: string[];
}

export const toHttpMethod = (method: string): HttpMethod | undefined =>
  Object.values(HttpMethod).find(
    (value) => String(value) === method.toUpperCase(),
  );

/** Matches the unique index: /users/{id} and /users/{userId} are the same. */
export const endpointKey = (endpoint: { method: string; path: string }) =>
  `${endpoint.method} ${endpoint.path.replace(/\{[^{}]*\}/g, '{}')}`;

/** Returns null when the path cannot be stored. */
export function normalizePath(path: string): string | null {
  const text = `/${path}`
    .replace(/[?#].*$/s, '')
    .replace(/\/{2,}/g, '/')
    .replaceAll('\0', '')
    .replace(/\p{Surrogate}/gu, '\uFFFD');
  return text.length > MAX_PATH ? null : text;
}

/**
 * Makes a full path relative to the environment it belongs to, because an
 * environment's base URL can already include a prefix such as /v1.
 * Without a host, any environment's prefix can match.
 */
export function relativeToBase(
  path: string,
  host: string | null,
  baseUrls: string[],
): string {
  for (const base of baseUrls) {
    const url = new URL(base);
    const prefix = url.pathname.replace(/\/+$/, '');
    if (!prefix || (host !== null && url.host !== host)) continue;
    if (path === prefix) return '/';
    if (path.startsWith(`${prefix}/`)) return path.slice(prefix.length);
  }
  return path;
}

export const summarize = (...values: unknown[]): string | null => {
  for (const value of values) {
    const text = cleanText(value, 500);
    if (text) return text;
  }
  return null;
};

/** Combines two requests for one endpoint in a file; the first one wins. */
function mergeEndpoints(
  first: ParsedEndpoint,
  second: ParsedEndpoint,
): ParsedEndpoint {
  const parameters = new Map<string, ApiParameter>();
  for (const item of [...second.parametersJson, ...first.parametersJson]) {
    parameters.set(`${item.in}:${item.name.toLowerCase()}`, item);
  }
  const responses = new Map<string, ApiResponseExample>();
  for (const item of [
    ...first.responseExamplesJson,
    ...second.responseExamplesJson,
  ]) {
    responses.set(JSON.stringify(item), item);
  }
  return {
    ...first,
    summary: first.summary ?? second.summary,
    authType: first.authType ?? second.authType,
    parametersJson: [...parameters.values()],
    requestSchemaJson: mergeBodies(
      first.requestSchemaJson,
      second.requestSchemaJson,
    ),
    responseExamplesJson: [...responses.values()].slice(0, MAX_RESPONSES),
    hasScripts: first.hasScripts || second.hasScripts,
  };
}

function mergeBodies(
  first: ApiBody | null,
  second: ApiBody | null,
): ApiBody | null {
  if (!first || !second) return first ?? second;
  if (mediaType(first) !== mediaType(second)) return first;
  return overlay(second, first);
}

const mediaType = (body: { contentType?: string | null }) =>
  body.contentType?.split(';')[0].trim().toLowerCase();

/** Copies the values that newer defines over older. */
const overlay = <T extends object>(older: T | undefined, newer: T): T =>
  ({
    ...older,
    ...Object.fromEntries(
      Object.entries(newer).filter(([, value]) => value != null),
    ),
  }) as T;

/**
 * The details to store when a file describes an endpoint that already exists.
 *
 * The same kind of file replaces them. Otherwise the two are combined, the new
 * file winning, and the endpoint stays marked as OpenAPI. That keeps its
 * schemas safe however many times a collection is imported.
 */
export function updateEndpoint(
  current: ParsedEndpoint,
  incoming: ParsedEndpoint,
): ParsedEndpoint {
  // An OpenAPI file says nothing about scripts, so it cannot clear the flag.
  const hasScripts =
    incoming.source === ApiEndpointSource.OPENAPI
      ? current.hasScripts
      : incoming.hasScripts;
  if (current.source === incoming.source) return { ...incoming, hasScripts };

  const parameterKey = (item: ApiParameter) =>
    `${item.in}:${item.name.toLowerCase()}`;
  const parameters = new Map(
    current.parametersJson.map((item) => [parameterKey(item), item]),
  );
  for (const item of incoming.parametersJson) {
    const key = parameterKey(item);
    parameters.set(key, overlay(parameters.get(key), item));
  }

  const statuses = new Set(
    incoming.responseExamplesJson.map(({ status }) => status),
  );
  const responses = [
    ...incoming.responseExamplesJson.map((item) =>
      overlay(
        current.responseExamplesJson.find(
          ({ status }) => status === item.status,
        ),
        item,
      ),
    ),
    ...current.responseExamplesJson.filter(
      ({ status }) => !statuses.has(status),
    ),
  ];

  const [older, newer] = [
    current.requestSchemaJson,
    incoming.requestSchemaJson,
  ];
  // Different content types cannot be combined; keep the one with a schema.
  const keepOlder =
    older && newer && mediaType(older) !== mediaType(newer) && older.schema;

  return {
    ...incoming,
    summary: incoming.summary ?? current.summary,
    authType: incoming.authType ?? current.authType,
    parametersJson: [...parameters.values()],
    requestSchemaJson: keepOlder ? older : mergeBodies(newer, older),
    responseExamplesJson: responses.slice(0, MAX_RESPONSES),
    hasScripts,
    source: ApiEndpointSource.OPENAPI,
  };
}

/** Collects endpoints, combining repeats of the same method and path. */
export class EndpointCollector {
  private readonly byKey = new Map<string, ParsedEndpoint>();
  readonly skipped: SkippedOperation[] = [];

  constructor(private readonly maxEndpoints = 1000) {}

  add(endpoint: ParsedEndpoint): void {
    const key = endpointKey(endpoint);
    const existing = this.byKey.get(key);
    this.byKey.set(
      key,
      existing ? mergeEndpoints(existing, endpoint) : endpoint,
    );
    if (this.byKey.size > this.maxEndpoints) {
      throw new ImportFileError(
        `This file has more than ${this.maxEndpoints} endpoints; split it into smaller files`,
      );
    }
  }

  skip(name: unknown, reason: string): void {
    this.skipped.push({ name: cleanText(name, 200) ?? 'Unnamed', reason });
  }

  get endpoints(): ParsedEndpoint[] {
    return [...this.byKey.values()];
  }
}
