import {
  cleanEvidence,
  isObject,
  isSecretName,
} from '../common/evidence-cleaner';
import type { ApiEndpoint } from '../database/entities/api-endpoint.entity';
import type {
  DiscoveredPage,
  PageField,
} from '../database/entities/discovered-page.entity';
import type { DetailedEvidence } from '../evidence/evidence.service';
import { PLANNING_LIMITS } from './planning-limits';

/**
 * What the model may know about one module. Each item has a short reference,
 * because a small model copies "P1" more reliably than a UUID.
 */
export interface EvidenceBundle {
  text: string;
  pages: Map<string, DiscoveredPage>;
  endpoints: Map<string, ApiEndpoint>;
}

/** Hides secrets and email addresses inside ordinary sentences. */
export const redactText = (text: string) =>
  text
    .replace(/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, '$1 [redacted]')
    .replace(/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, '[redacted]')
    .replace(/\b[\w.%+-]+@[\w-]+(\.[\w-]+)+\b/g, '[email]')
    .replace(
      /\b(pass(word|code|phrase)?|pwd|token|secret|api[ _-]?key|pin|otp)(\s*[:=]\s*|\s+is\s+(?=["'`]))("[^"]*"|'[^']*'|`[^`]*`|\S+)/gi,
      '$1$3[redacted]',
    )
    .replace(/\b(?=[\w-]*\d)(?=[\w-]*[A-Za-z])[\w-]{32,}\b/g, '[redacted]');

const short = (value: unknown, max = 80) =>
  redactText(cleanEvidence(value, max) ?? '').replace(/\s+/g, ' ');

const listOf = (items: string[], max: number) =>
  [...new Set(items.filter(Boolean))].slice(0, max).join('; ');

const quoted = (text: string) => (text ? `"${text}"` : '');

const describeField = ({ label, name, type, required }: PageField) =>
  `"${short(label ?? name ?? type)}" (${type}${required ? ', required' : ''})`;

function describePage(ref: string, page: DiscoveredPage): string {
  const { path, title, pageType, elementsJson: elements } = page;
  const lines = [
    [
      `${ref}: page ${short(path, 200)}`,
      title ? ` titled "${short(title)}"` : '',
      pageType ? `, probably a ${pageType} page` : '',
    ].join(''),
  ];
  if (!elements) {
    lines.push('  needs a sign-in, so its content is unknown');
    return lines.join('\n');
  }
  const add = (name: string, text: string) => {
    if (text) lines.push(`  ${name}: ${text}`);
  };
  const headings = elements.headings.map(({ text }) => quoted(short(text)));
  add('headings', listOf(headings, 8));
  for (const form of elements.forms.slice(0, 4)) {
    const fields = listOf(form.fields.map(describeField), 12);
    const buttons = form.buttons.map((text) => quoted(short(text)));
    add('form', `fields ${fields || 'none'}; buttons ${listOf(buttons, 4)}`);
  }
  add('other fields', listOf(elements.fields.map(describeField), 8));
  const buttons = elements.buttons.map((text) => quoted(short(text)));
  add('buttons', listOf(buttons, 12));
  const links = elements.links
    .filter(({ external }) => !external)
    .map(({ text }) => quoted(short(text, 50)));
  add('links', listOf(links, 12));
  return lines.join('\n');
}

/** Field names and types only; example values may be personal data. */
function describeSchema(schema: unknown, depth = 0): string {
  if (!isObject(schema) || depth > 3) return 'any';
  if (isObject(schema.properties)) {
    const required = Array.isArray(schema.required) ? schema.required : [];
    const fields = Object.entries(schema.properties)
      .slice(0, 20)
      .map(([name, value]) => {
        const mark = required.includes(name) ? ' (required)' : '';
        return `${short(name, 60)}${mark}: ${describeSchema(value, depth + 1)}`;
      });
    return `{ ${fields.join(', ')} }`;
  }
  if (schema.type === 'array') {
    return `array of ${describeSchema(schema.items, depth + 1)}`;
  }
  if (Array.isArray(schema.enum) && schema.enum.length <= 8) {
    const values = schema.enum.map((item) => short(String(item), 30));
    return `one of ${values.join('/')}`;
  }
  return typeof schema.type === 'string' ? schema.type : 'any';
}

function describeExample(value: unknown, depth = 0): string {
  if (depth > 3 || value === null || value === undefined) return 'any';
  if (Array.isArray(value)) {
    return `array of ${describeExample(value[0], depth + 1)}`;
  }
  if (isObject(value)) {
    const fields = Object.entries(value)
      .slice(0, 20)
      .map(([name, item]) => {
        return `${short(name, 60)}: ${describeExample(item, depth + 1)}`;
      });
    return `{ ${fields.join(', ')} }`;
  }
  return typeof value;
}

/** The fields of a successful response, if the import described them. */
export function describeResponse(endpoint: ApiEndpoint): string | undefined {
  const success = endpoint.responseExamplesJson.find(
    ({ status, schema, example }) =>
      status.startsWith('2') && (isObject(schema) || example !== undefined),
  );
  if (!success) return undefined;
  return isObject(success.schema)
    ? describeSchema(success.schema)
    : describeExample(success.example);
}

function describeEndpoint(ref: string, endpoint: ApiEndpoint): string {
  const { method, path, summary, authType } = endpoint;
  const lines = [
    [
      `${ref}: ${method} ${short(path, 200)}`,
      summary ? ` "${short(summary, 120)}"` : '',
      authType ? ', needs a sign-in' : '',
    ].join(''),
  ];
  const parameters = endpoint.parametersJson
    .filter(({ in: place, name }) => {
      return (place === 'path' || place === 'query') && !isSecretName(name);
    })
    .map(({ name, required, in: place }) => {
      return `${short(name, 60)} (${place}${required ? ', required' : ''})`;
    });
  if (parameters.length > 0) {
    lines.push(`  parameters: ${listOf(parameters, 12)}`);
  }
  const body = endpoint.requestSchemaJson;
  if (body?.schema) lines.push(`  JSON body: ${describeSchema(body.schema)}`);
  else if (body?.example) {
    lines.push(`  JSON body: ${describeExample(body.example)}`);
  }
  const statuses = endpoint.responseExamplesJson.map(({ status }) => status);
  if (statuses.length > 0) {
    lines.push(`  documented statuses: ${listOf(statuses, 10)}`);
  }
  const response = describeResponse(endpoint);
  if (response) lines.push(`  response: ${response}`);
  return lines.join('\n');
}

/** Items that do not fit are left out whole, so nothing is cut mid-way. */
export function buildBundle(evidence: DetailedEvidence): EvidenceBundle {
  const pages = new Map<string, DiscoveredPage>();
  const endpoints = new Map<string, ApiEndpoint>();
  const parts: string[] = [];
  let left = PLANNING_LIMITS.maxEvidenceChars;
  const fits = (text: string): boolean => {
    if (text.length > left) return false;
    left -= text.length;
    parts.push(text);
    return true;
  };
  // Taking turns keeps many pages from crowding out every endpoint.
  const count = Math.max(evidence.pages.length, evidence.endpoints.length);
  for (let i = 0; i < count; i += 1) {
    const page = evidence.pages.at(i);
    const pageRef = `P${pages.size + 1}`;
    if (page && fits(describePage(pageRef, page))) pages.set(pageRef, page);

    const endpoint = evidence.endpoints.at(i);
    const endpointRef = `E${endpoints.size + 1}`;
    if (endpoint && fits(describeEndpoint(endpointRef, endpoint))) {
      endpoints.set(endpointRef, endpoint);
    }
  }
  return { text: parts.join('\n'), pages, endpoints };
}
