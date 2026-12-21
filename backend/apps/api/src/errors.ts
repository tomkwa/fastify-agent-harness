import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

// Only transport errors are global. A route explicitly maps its own conflicts.
export function httpErrors(invalid: string, conflicts: Readonly<Record<string, string>> = {}) {
  return function respond(error: FastifyError, _request: FastifyRequest, reply: FastifyReply) {
    switch (error.code) {
      case 'FST_ERR_VALIDATION':
      case 'FST_ERR_CTP_INVALID_CONTENT_LENGTH':
      case 'FST_ERR_CTP_EMPTY_JSON_BODY':
      case 'FST_ERR_CTP_INVALID_JSON_BODY':
        void reply.code(400).send({ error: invalid });
        return;
      case 'FST_ERR_CTP_BODY_TOO_LARGE':
        void reply.code(413).send({ error: 'PAYLOAD_TOO_LARGE' });
        return;
      case 'FST_ERR_CTP_INVALID_MEDIA_TYPE':
        void reply.code(415).send({ error: 'UNSUPPORTED_MEDIA_TYPE' });
        return;
      default:
        if (Object.hasOwn(conflicts, error.code)) {
          void reply.code(409).send({ error: conflicts[error.code] });
          return;
        }
        void reply.code(500).send({ error: 'INTERNAL_ERROR' });
    }
  };
}
