// Syntactic guardrails for cases that remain legal TypeScript. Never auto-fix money or errors.
const rule = (message, visitor) => ({
  meta: { type: 'problem', schema: [], messages: { forbidden: message } },
  create(context) {
    return visitor((node) => context.report({ node, messageId: 'forbidden' }));
  },
});

export default {
  meta: { name: 'monolith' },
  rules: {
    'no-number-or-zero': rule(
      '[QUALITY-004] Number(x) || 0 masks invalid input. Parse and validate the amount before saving it.',
      (report) => ({
        LogicalExpression(node) {
          if (
            node.operator === '||' &&
            node.right.value === 0 &&
            node.left.type === 'CallExpression' &&
            node.left.callee.name === 'Number'
          ) {
            report(node);
          }
        },
      }),
    ),
    'no-swallowed-rejections': rule(
      '[QUALITY-003] Do not swallow a rejection. Propagate it or throw a domain error with a cause.',
      (report) => ({
        CallExpression(node) {
          const handler = node.arguments[0];
          if (
            node.callee.type !== 'MemberExpression' ||
            node.callee.property.name !== 'catch' ||
            !handler ||
            !['ArrowFunctionExpression', 'FunctionExpression'].includes(handler.type)
          ) {
            return;
          }
          const body = handler.body;
          const fallback =
            body.type === 'BlockStatement'
              ? body.body.length === 0 || (body.body.length === 1 && body.body[0].type === 'ReturnStatement')
              : ['Literal', 'ArrayExpression', 'ObjectExpression'].includes(body.type) ||
                body.name === 'undefined';
          if (fallback) {
            report(node);
          }
        },
      }),
    ),
    'no-double-cast': rule(
      '[TS-005] Replace double type assertions with validation and narrowing.',
      (report) => ({
        TSAsExpression(node) {
          if (node.expression.type === 'TSAsExpression') {
            report(node);
          }
        },
      }),
    ),
  },
};
