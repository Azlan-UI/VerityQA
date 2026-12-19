import type { Request, Response } from 'playwright';
import {
  endpointKey,
  normalizePath,
  relativeToBase,
  toHttpMethod,
} from '../../common/endpoint-path';
import { cleanText } from '../../common/evidence-cleaner';
import type { HttpMethod } from '../../database/entities/api-endpoint.enums';
import { isStaticFile, templatePath } from './crawl-scope';

const MAX_ENDPOINTS = 500;
const MAX_QUERY_NAMES = 50;

/** Names and types only: values, bodies and credentials are never kept. */
export interface ObservedEndpoint {
  method: HttpMethod;
  /** With IDs replaced, such as /users/{id}. */
  path: string;
  /** One real path, to match against imported paths such as /users/{name}. */
  samplePath: string;
  authType: string | null;
  requestContentType: string | null;
  queryNames: Set<string>;
  /** Status code to content type. Empty if the request was not sent. */
  responses: Map<number, string | null>;
}

const mediaType = (value: string | undefined) =>
  cleanText(value?.split(';')[0], 100)?.toLowerCase() ?? null;

/** Collects the API calls that pages make by themselves while loading. */
export class ObservedEndpoints {
  private readonly byKey = new Map<string, ObservedEndpoint>();

  constructor(
    private readonly allowedHosts: string[],
    private readonly baseUrl: string,
  ) {}

  get all(): ObservedEndpoint[] {
    return [...this.byKey.values()];
  }

  /** Call without a response for a request that was seen but not sent. */
  add(request: Request, response?: Response): void {
    if (!['xhr', 'fetch'].includes(request.resourceType())) return;
    const method = toHttpMethod(request.method());
    const url = new URL(request.url());
    if (!method || !this.allowedHosts.includes(url.hostname)) return;
    if (isStaticFile(url.pathname.replace(/\.json$/i, ''))) return;

    const contentType = mediaType(response?.headers()['content-type']);
    // Scripts also fetch pages and page fragments, which are not API calls.
    if (contentType && /^text\/(html|x-component)$/.test(contentType)) return;

    const samplePath = normalizePath(
      relativeToBase(url.pathname, url.host, [this.baseUrl]),
    );
    if (!samplePath) return;
    const endpoint = this.entry(method, samplePath);
    if (!endpoint) return;

    const headers = request.headers();
    // Only the scheme: "bearer" is safe to store, the token is not.
    const scheme = /^(basic|bearer|digest)\s/i.exec(
      headers.authorization ?? '',
    );
    endpoint.authType ??= scheme?.[1].toLowerCase() ?? null;
    endpoint.requestContentType ??= mediaType(headers['content-type']);
    for (const name of url.searchParams.keys()) {
      const text = cleanText(name, 200);
      if (text && endpoint.queryNames.size < MAX_QUERY_NAMES) {
        endpoint.queryNames.add(text);
      }
    }
    if (response) endpoint.responses.set(response.status(), contentType);
  }

  private entry(
    method: HttpMethod,
    samplePath: string,
  ): ObservedEndpoint | null {
    const path = templatePath(samplePath);
    const key = endpointKey({ method, path });
    const existing = this.byKey.get(key);
    if (existing) return existing;
    if (this.byKey.size >= MAX_ENDPOINTS) return null;
    const created: ObservedEndpoint = {
      method,
      path,
      samplePath,
      authType: null,
      requestContentType: null,
      queryNames: new Set(),
      responses: new Map(),
    };
    this.byKey.set(key, created);
    return created;
  }
}
