// Request and reply format only. Orders validates the public module boundary independently.
const text = { type: 'string', not: { pattern: String.raw`[\u0000\uD800-\uDFFF]` } };
export const orderId = { ...text, maxLength: 128, pattern: String.raw`\S` };
export const note = { ...text, maxLength: 500 };

export const orderParams = { type: 'object', required: ['orderId'], properties: { orderId } };
export const orderReply = {
  200: {
    type: 'object',
    required: ['orderId', 'amountCents', 'note', 'invoice', 'version'],
    additionalProperties: false,
    properties: {
      orderId: { type: 'string' },
      amountCents: { type: 'integer' },
      note: { type: 'string' },
      invoice: { type: 'string', enum: ['issued', 'waiting', 'stuck'] },
      version: { type: 'string' },
    },
  },
};
