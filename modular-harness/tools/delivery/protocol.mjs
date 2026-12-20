// Local consistency and freshness only. These checks do not authenticate a person or a model.
import { createHash } from 'node:crypto';

export const stages = ['idea', 'refine', 'spec', 'plan', 'build', 'review', 'pr'];
export const stagesFor = (risk) =>
  risk === 'high' ? [...stages.slice(0, 4), 'cases', ...stages.slice(4)] : stages;

export const digest = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');
export const ensure = (ok, message) => {
  if (!ok) {
    throw new Error('[FACTORY] ' + message);
  }
};
export const validName = (id) =>
  typeof id === 'string' && id.length <= 48 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/.test(id);
export const textField = (s) => typeof s === 'string' && s.trim().length > 0 && s.length <= 1600;
export const keys = (value, fields) =>
  value &&
  typeof value === 'object' &&
  !Array.isArray(value) &&
  Object.keys(value).sort().join(' ') === fields.split(' ').sort().join(' ');

export function inspectAnswer(answer, stage, pending) {
  ensure(
    keys(answer, 'stage verdict summary findings resolved') &&
      answer.stage === stage &&
      textField(answer.summary) &&
      Array.isArray(answer.findings) &&
      answer.findings.length <= 20 &&
      Array.isArray(answer.resolved) &&
      answer.resolved.length <= 60,
    'Invalid stage, verdict or summary.',
  );
  const ids = [...answer.resolved];
  const open = [];
  for (const f of answer.findings) {
    ensure(
      (keys(f, 'id severity where evidence fix') ||
        (keys(f, 'id severity where evidence fix priority') &&
          ((['P0', 'P1'].includes(f.priority) && f.severity === 'blocker') ||
            (f.priority === 'P2' && ['should', 'nit'].includes(f.severity)) ||
            (f.priority === 'P3' && f.severity === 'nit')))) &&
        ['blocker', 'should', 'nit'].includes(f.severity) &&
        [f.where, f.evidence, f.fix].every(textField),
      'Each finding needs location, evidence, minimal fix and consistent severity/priority.',
    );
    ids.push(f.id);
    if (f.severity !== 'nit') {
      open.push(f.id);
    }
  }
  ensure(
    ids.every((id) => typeof id === 'string' && /^[A-Z][0-9]{1,3}$/.test(id)) &&
      new Set(ids).size === ids.length,
    'Use distinct IDs, e.g. S1.',
  );
  ensure(
    pending.every((id) => open.includes(id) || answer.resolved.includes(id)) &&
      answer.resolved.every((id) => pending.includes(id)),
    'Resolve or retain each open ID explicitly.',
  );
  ensure(answer.verdict === (open.length ? 'CHANGES' : 'APPROVE'), 'Verdict conflicts with open issues.');
  return open;
}

// A content reference is safe to show in chat. It is not a credential.
export const ticketFor = (request) => digest(request.header).slice(0, 20);
export function issue(request, answer, role) {
  const { header, payload } = request;
  ensure(request.stage === header.stage && digest(payload) === header.target, 'Altered request.');
  ensure(header.previous === digest(request.previous), 'Altered review history.');
  ensure(role === header.role, 'Wrong role for this step.');
  inspectAnswer(answer, header.stage, header.pending);
  const channel = role === 'reviewer' ? 'subagent' : 'chat';
  return { header, answer, channel, checksum: digest([header, answer, channel]) };
}

export function verifyEvent(event) {
  ensure(
    keys(event, 'header answer channel checksum') &&
      ['reviewer', 'product'].includes(event.header?.role) &&
      event.channel === (event.header.role === 'reviewer' ? 'subagent' : 'chat'),
    'Unexpected role or channel.',
  );
  ensure(event.checksum === digest([event.header, event.answer, event.channel]), 'Review checksum changed.');
}
