import { Collection, Item, Url } from 'postman-collection';
import type {
  ApiBody,
  ApiParameter,
  ApiResponseExample,
} from '../../database/entities/api-endpoint.entity';
import { ApiEndpointSource } from '../../database/entities/api-endpoint.enums';
import {
  normalizePath,
  relativeToBase,
  toHttpMethod,
} from '../../common/endpoint-path';
import {
  cleanText,
  EvidenceCleaner,
  isObject,
  isSecretName,
  type Json,
} from '../../common/evidence-cleaner';
import {
  EndpointCollector,
  ImportFileError,
  summarize,
  type ImportTarget,
  type ParsedImport,
} from './parsed-import';

const LOCAL_HOST = /^(localhost|127\.\d+\.\d+\.\d+|0\.0\.0\.0|\[::1\])$/i;
const MAX_PARAMETERS = 100;
const MAX_RESPONSES = 20;

interface KeyValue {
  key?: unknown;
  value?: unknown;
  disabled?: unknown;
  description?: unknown;
  type?: unknown;
}

/**
 * Reads a Postman Collection v2.x. It only reads stored values: scripts are
 * never run, and the SDK's variable substitution is never called because it
 * evaluates dynamic variables such as {{$randomInt}}.
 */
export function parsePostman(doc: Json, target: ImportTarget): ParsedImport {
  if (!Array.isArray(doc.item)) {
    throw new ImportFileError('This Postman collection has no requests');
  }
  const collection = new Collection(doc);
  const variables = collectionVariables(doc);
  const collector = new EndpointCollector();

  collection.forEachItem((item) => {
    const request = item.request;
    const method = toHttpMethod(String(request?.method ?? ''));
    if (!request || !method) {
      collector.skip(item.name, 'This HTTP method is not supported');
      return;
    }
    const url = withKnownHost(request.url, variables);
    const { host, hostname } = literalHost(url);
    if (
      hostname !== null &&
      !LOCAL_HOST.test(hostname) &&
      !target.allowedHosts.includes(hostname)
    ) {
      collector.skip(
        item.name,
        `${hostname.slice(0, 253)} is not in this connection's allowed hosts`,
      );
      return;
    }
    const segments = (url.path ?? []).map(toTemplate);
    const path = normalizePath(segments.join('/'));
    if (!path) {
      collector.skip(item.name, 'The path is too long');
      return;
    }
    const cleaner = new EvidenceCleaner();
    collector.add({
      method,
      path: relativeToBase(path, host, target.baseUrls),
      summary: summarize(item.name),
      authType: authType(item),
      parametersJson: parameters(item, url, path, cleaner),
      requestSchemaJson: requestBody(item, cleaner),
      responseExamplesJson: responses(item, cleaner),
      hasScripts: hasScripts(item),
      source: ApiEndpointSource.POSTMAN,
    });
  });

  return {
    source: ApiEndpointSource.POSTMAN,
    title:
      cleanText(isObject(doc.info) ? doc.info.name : null, 200) ?? 'Untitled',
    endpoints: collector.endpoints,
    skipped: collector.skipped,
  };
}

function collectionVariables(doc: Json): Map<string, string> {
  const found = new Map<string, string>();
  for (const item of asList(doc.variable)) {
    if (typeof item.key === 'string' && typeof item.value === 'string') {
      found.set(item.key, item.value);
    }
  }
  return found;
}

/** Replaces a leading {{baseUrl}} when the collection itself defines it. */
function withKnownHost(url: Url, variables: Map<string, string>): Url {
  const text = url.toString();
  const match = /^(?:https?:\/\/)?\{\{([^{}]+)\}\}/i.exec(text);
  const value = match && variables.get(match[1].trim())?.trim();
  if (!match || !value || value.includes('{{')) return url;
  // The original URL keeps the query descriptions and path variables.
  return new Url(value.replace(/\/+$/, '') + text.slice(match[0].length));
}

/** The host when it is written out, or null when it is a variable. */
function literalHost(url: Url): {
  host: string | null;
  hostname: string | null;
} {
  const raw = url.host;
  const hostname = (Array.isArray(raw) ? raw.join('.') : '').toLowerCase();
  if (!hostname || hostname.includes('{{')) {
    return { host: null, hostname: null };
  }
  const port = url.port ? String(url.port) : '';
  const standard = !port || port === '80' || port === '443';
  return { host: standard ? hostname : `${hostname}:${port}`, hostname };
}

/** Turns :id and {{id}} into {id}. */
const toTemplate = (segment: unknown) =>
  String(segment)
    .replace(/^:([^/]+)$/, '{$1}')
    .replace(/\{\{([^{}]+)\}\}/g, '{$1}');

function authType(item: Item): string | null {
  // Includes auth inherited from folders and the collection.
  const type = cleanText(item.getAuth()?.type, 120)?.toLowerCase();
  return type && type !== 'noauth' ? type : null;
}

function parameters(
  item: Item,
  url: Url,
  path: string,
  cleaner: EvidenceCleaner,
): ApiParameter[] {
  const { request } = item;
  const found = new Map<string, ApiParameter>();
  const add = (
    location: ApiParameter['in'],
    entry: KeyValue,
    required: boolean,
  ) => {
    const name = cleanText(entry.key, 200);
    if (!name) return;
    found.set(`${location}:${name.toLowerCase()}`, {
      in: location,
      name,
      required,
      description: description(entry.description),
      example: cleaner.value(entry.value ?? undefined, isSecretName(name)),
    });
  };

  for (const [, name] of path.matchAll(/\{([^{}]+)\}/g)) {
    const entry = request.url.variables
      .all()
      .find((variable) => variable.key === name);
    add('path', { ...(entry as KeyValue | undefined), key: name }, true);
  }
  const query = [...url.query.all(), ...request.url.query.all()];
  for (const entry of query as KeyValue[]) {
    add('query', entry, entry.disabled !== true);
  }
  for (const entry of request.headers.all() as KeyValue[]) {
    // Authentication is described by authType, so its header adds nothing.
    if (/^(authorization|cookie)$/i.test(String(entry.key))) continue;
    add('header', entry, entry.disabled !== true);
  }
  return [...found.values()].slice(0, MAX_PARAMETERS);
}

function requestBody(item: Item, cleaner: EvidenceCleaner): ApiBody | null {
  const body = item.request.body;
  if (!body || body.isEmpty()) return null;
  const raw = body.toJSON() as unknown as Json;
  const header = cleanText(item.request.headers.get('Content-Type'), 200);

  switch (raw.mode) {
    case 'raw': {
      const example = parseJson(raw.raw);
      const contentType =
        header ?? (example === undefined ? 'text/plain' : 'application/json');
      return { contentType, example: cleaner.value(example) };
    }
    case 'urlencoded':
      return {
        contentType: 'application/x-www-form-urlencoded',
        example: cleaner.value(fields(raw.urlencoded)),
      };
    case 'formdata':
      return {
        contentType: 'multipart/form-data',
        example: cleaner.value(fields(raw.formdata)),
      };
    case 'graphql':
      return {
        contentType: 'application/json',
        example: cleaner.value(graphql(raw.graphql)),
      };
    case 'file':
      return { contentType: header ?? 'application/octet-stream' };
    default:
      return null;
  }
}

function responses(item: Item, cleaner: EvidenceCleaner): ApiResponseExample[] {
  return item.responses
    .all()
    .filter((response) => response.code >= 100 && response.code <= 599)
    .slice(0, MAX_RESPONSES)
    .map((response) => ({
      status: String(response.code),
      description: cleanText(response.name, 500),
      contentType:
        cleanText(response.headers?.get('Content-Type'), 200) ?? null,
      example: cleaner.value(parseJson(response.body)),
    }));
}

/** Folder and collection scripts run for every request inside them. */
function hasScripts(item: Item): boolean {
  const runsScript = (node: unknown): boolean =>
    isObject(node) &&
    'events' in node &&
    (node as unknown as Item).events
      .all()
      .some((event) => [event.script?.exec].flat().join('').trim() !== '');
  let found = runsScript(item);
  item.forEachParent({ withRoot: true }, (parent: unknown) => {
    found ||= runsScript(parent);
  });
  return found;
}

/**
 * Parses a JSON body, tolerating unquoted {{variables}}. Anything else is
 * left out, because secrets in free text cannot be redacted reliably.
 */
function parseJson(text: unknown): unknown {
  if (typeof text !== 'string' || !text.trim()) return undefined;
  for (const candidate of [
    text,
    text.replace(/([:[,]\s*)(\{\{[^{}"]+\}\})/g, '$1"$2"'),
  ]) {
    try {
      return JSON.parse(candidate) as unknown;
    } catch {
      // Try the next form.
    }
  }
  return undefined;
}

function fields(list: unknown): Json {
  return Object.fromEntries(
    asList(list).map((entry) => [
      cleanText(entry.key, 200) ?? '',
      entry.type === 'file' ? '[file]' : (entry.value ?? ''),
    ]),
  );
}

function graphql(value: unknown): unknown {
  if (!isObject(value)) return undefined;
  return { query: value.query, variables: parseJson(value.variables) };
}

const asList = (value: unknown): KeyValue[] =>
  Array.isArray(value) ? value.filter(isObject) : [];

const description = (value: unknown) =>
  cleanText(isObject(value) ? value.content : value, 500);
