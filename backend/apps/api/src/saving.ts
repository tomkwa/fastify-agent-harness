import type { RouteOptions } from 'fastify';

const saveId = { type: 'string', pattern: '^[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}$' };

// A route that creates a document.
export interface CreateHeaders {
  'idempotency-key': string;
}
export const createHeaders = {
  type: 'object',
  required: ['idempotency-key'],
  properties: { 'idempotency-key': saveId },
};

// A route that changes a document. If-Match carries the version from the screen in quotes, such as "7.120".
export interface ChangeHeaders extends CreateHeaders {
  'if-match': string;
}
export const changeHeaders = {
  type: 'object',
  required: ['idempotency-key', 'if-match'],
  properties: { 'idempotency-key': saveId, 'if-match': { type: 'string', pattern: String.raw`^"\d{1,10}\.\d{1,10}"$` } },
};
export function saveOf(headers: ChangeHeaders) {
  return { saveId: headers['idempotency-key'], version: headers['if-match'].slice(1, -1) };
}

// The API does not start with a route that could write twice or over somebody else's change.
export function requireSave({ method, url, schema, config }: RouteOptions): void {
  const reads = [method].flat().every((name) => ['GET', 'HEAD', 'OPTIONS'].includes(name));
  const reason = config && 'writesNothing' in config && config.writesNothing;
  // Any other method, and an address with a parameter, names a document that already exists.
  const creates = method === 'POST' && !/[:*]/.test(url);
  const isSave = schema?.headers === changeHeaders || (schema?.headers === createHeaders && creates);
  if (!reads && !isSave && !(typeof reason === 'string' && reason.trim())) {
    throw new Error(
      `${String(method)} ${url} writes without createHeaders or changeHeaders from apps/api/src/saving.ts. ` +
        "If it writes nothing, say why in config: { writesNothing: '…' }.",
    );
  }
}
