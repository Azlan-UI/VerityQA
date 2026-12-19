import { parse as parseYaml } from 'yaml';
import { isObject, type Json } from '../../common/evidence-cleaner';
import { parseOpenApi } from './openapi.parser';
import {
  ImportFileError,
  type ImportTarget,
  type ParsedImport,
} from './parsed-import';
import { parsePostman } from './postman.parser';

/** Works out what kind of API file this is and reads its endpoints. */
export function parseApiFile(
  content: Buffer,
  target: ImportTarget,
): ParsedImport {
  try {
    const result = parseDocument(readDocument(content), target);
    if (result.endpoints.length === 0) {
      const reason = result.skipped[0]?.reason;
      throw new ImportFileError(
        reason
          ? `No endpoints could be imported: ${reason}`
          : 'This file has no endpoints to import',
      );
    }
    return result;
  } catch (error) {
    if (error instanceof ImportFileError) throw error;
    // Library messages can quote the file, so they are not passed on.
    throw new ImportFileError('This file is damaged or has an invalid format');
  }
}

function readDocument(content: Buffer): Json {
  const text = content
    .toString('utf8')
    .replace(/^\uFEFF/, '')
    .trim();
  let doc: unknown;
  try {
    doc = /^[{[]/.test(text)
      ? JSON.parse(text)
      : // 'error' hides warnings; 'silent' would also accept broken files.
        parseYaml(text, { logLevel: 'error' });
  } catch {
    throw new ImportFileError('This file is not valid JSON or YAML');
  }
  if (!isObject(doc)) {
    throw new ImportFileError(
      'This file is not a Postman collection or OpenAPI document',
    );
  }
  // Postman's own API wraps the collection.
  return isObject(doc.collection) ? doc.collection : doc;
}

function parseDocument(doc: Json, target: ImportTarget): ParsedImport {
  // YAML reads an unquoted version such as 3.1 as a number.
  if (/^3(\.|$)/.test(String(doc.openapi))) return parseOpenApi(doc, target);
  if (doc.swagger !== undefined) {
    throw new ImportFileError(
      'Swagger 2.0 is not supported; convert the file to OpenAPI 3 first',
    );
  }
  const schema = isObject(doc.info) ? String(doc.info.schema) : '';
  if (/\/collection\/v2\.\d+\.\d+\//.test(schema)) {
    return parsePostman(doc, target);
  }
  if (Array.isArray(doc.requests)) {
    throw new ImportFileError(
      'Postman Collection v1 is not supported; export it as v2.1',
    );
  }
  throw new ImportFileError(
    'This file is not a Postman collection or OpenAPI 3 document',
  );
}
