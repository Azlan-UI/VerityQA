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

const OTHER_METHODS = new Set(['head', 'options', 'trace', 'query']);
const LOCATIONS = ['path', 'query', 'header', 'cookie'] as const;
const MAX_PARAMETERS = 100;

/** Reads an OpenAPI 3.x document. Never fetches anything it refers to. */
export function parseOpenApi(doc: Json, target: ImportTarget): ParsedImport {
  if (!isObject(doc.paths)) {
    throw new ImportFileError('This OpenAPI document has no paths');
  }
  const collector = new EndpointCollector();
  const prefix = serverPath(doc);

  for (const [template, rawItem] of Object.entries(doc.paths)) {
    if (!template.startsWith('/')) continue;
    const item = new EvidenceCleaner(doc).resolve(rawItem);
    if (!isObject(item)) continue;

    for (const [key, operation] of Object.entries(item)) {
      const label = `${key.toUpperCase()} ${template}`;
      if (OTHER_METHODS.has(key)) {
        collector.skip(label, 'This HTTP method is not supported');
        continue;
      }
      const method = toHttpMethod(key);
      if (!method || key !== key.toLowerCase() || !isObject(operation)) {
        continue;
      }
      const path = normalizePath(prefix + template);
      if (!path) {
        collector.skip(label, 'The path is too long');
        continue;
      }
      const cleaner = new EvidenceCleaner(doc);
      collector.add({
        method,
        path: relativeToBase(path, null, target.baseUrls),
        summary: summarize(
          operation.summary,
          item.summary,
          operation.operationId,
          operation.description,
        ),
        authType: authType(doc, operation, cleaner),
        parametersJson: parameters(item, operation, template, cleaner),
        requestSchemaJson: requestBody(operation, cleaner),
        responseExamplesJson: responses(operation, cleaner),
        hasScripts: false,
        source: ApiEndpointSource.OPENAPI,
      });
    }
  }

  return {
    source: ApiEndpointSource.OPENAPI,
    title:
      cleanText(isObject(doc.info) ? doc.info.title : null, 200) ?? 'Untitled',
    endpoints: collector.endpoints,
    skipped: collector.skipped,
  };
}

/** The path part of the first server URL, such as /v1. */
function serverPath(doc: Json): string {
  const server: unknown = Array.isArray(doc.servers) ? doc.servers[0] : null;
  if (!isObject(server) || typeof server.url !== 'string') return '';
  const variables = isObject(server.variables) ? server.variables : {};
  const url = server.url.replace(/\{([^{}]+)\}/g, (match, name: string) => {
    const variable = variables[name];
    return isObject(variable) && typeof variable.default === 'string'
      ? variable.default
      : match;
  });
  return url.replace(/^([a-z][a-z\d+.-]*:)?\/\/[^/]*/i, '').replace(/\/+$/, '');
}

function authType(
  doc: Json,
  operation: Json,
  cleaner: EvidenceCleaner,
): string | null {
  const security = operation.security ?? doc.security;
  if (!Array.isArray(security)) return null;
  const components = isObject(doc.components) ? doc.components : {};
  const schemes = isObject(components.securitySchemes)
    ? components.securitySchemes
    : {};
  const types = security
    .filter(isObject)
    .flatMap((requirement) => Object.keys(requirement))
    .map((name) => {
      const scheme = cleaner.resolve(schemes[name]);
      if (!isObject(scheme)) return 'unknown';
      return scheme.type === 'http' ? scheme.scheme : scheme.type;
    })
    .filter((type) => typeof type === 'string')
    .map((type) => type.toLowerCase());
  return cleanText([...new Set(types)].join(', '), 120) ?? null;
}

function parameters(
  item: Json,
  operation: Json,
  template: string,
  cleaner: EvidenceCleaner,
): ApiParameter[] {
  const found = new Map<string, ApiParameter>();
  // Operation parameters override the ones shared by the whole path.
  for (const list of [item.parameters, operation.parameters]) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const parameter = cleaner.resolve(raw);
      if (!isObject(parameter)) continue;
      const location = LOCATIONS.find((value) => value === parameter.in);
      const name = cleanText(parameter.name, 200);
      if (!location || !name) continue;
      const secret = location === 'cookie' || isSecretName(name);
      const media = pickMedia(parameter.content, cleaner);
      found.set(`${location}:${name}`, {
        in: location,
        name,
        required: location === 'path' || parameter.required === true,
        description: cleanText(parameter.description, 500),
        schema: cleaner.schema(parameter.schema ?? media?.body.schema, secret),
        example: cleaner.value(firstExample(parameter, cleaner), secret),
      });
    }
  }
  for (const [, raw] of template.matchAll(/\{([^{}]+)\}/g)) {
    const name = cleanText(raw, 200);
    if (name && !found.has(`path:${name}`)) {
      found.set(`path:${name}`, { in: 'path', name, required: true });
    }
  }
  return [...found.values()].slice(0, MAX_PARAMETERS);
}

function requestBody(
  operation: Json,
  cleaner: EvidenceCleaner,
): ApiBody | null {
  const body = cleaner.resolve(operation.requestBody);
  if (!isObject(body)) return null;
  const media = pickMedia(body.content, cleaner);
  if (!media) return null;
  return {
    contentType: media.contentType,
    required: body.required === true,
    schema: cleaner.schema(media.body.schema),
    example: cleaner.value(firstExample(media.body, cleaner)),
  };
}

function responses(
  operation: Json,
  cleaner: EvidenceCleaner,
): ApiResponseExample[] {
  if (!isObject(operation.responses)) return [];
  return Object.entries(operation.responses)
    .filter(([status]) => /^([1-5](\d\d|XX)|default)$/i.test(status))
    .slice(0, 20)
    .map(([status, raw]) => {
      const response = cleaner.resolve(raw);
      if (!isObject(response)) return { status };
      const media = pickMedia(response.content, cleaner);
      return {
        status,
        description: cleanText(response.description, 500),
        contentType: media?.contentType ?? null,
        schema: cleaner.schema(media?.body.schema),
        example: cleaner.value(firstExample(media?.body ?? {}, cleaner)),
      };
    });
}

/** Prefers JSON when an operation offers several content types. */
function pickMedia(
  content: unknown,
  cleaner: EvidenceCleaner,
): { contentType: string | null; body: Json } | null {
  if (!isObject(content)) return null;
  const types = Object.keys(content);
  const type = types.find((name) => /[/+]json\b/i.test(name)) ?? types[0];
  if (type === undefined) return null;
  const body = cleaner.resolve(content[type]);
  return {
    contentType: cleanText(type, 200) ?? null,
    body: isObject(body) ? body : {},
  };
}

function firstExample(holder: Json, cleaner: EvidenceCleaner): unknown {
  if (holder.example !== undefined) return holder.example;
  if (!isObject(holder.examples)) return undefined;
  const example = cleaner.resolve(Object.values(holder.examples)[0]);
  return isObject(example) ? example.value : undefined;
}
