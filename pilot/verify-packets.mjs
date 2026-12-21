// Verify correspondence with the reviewed versions. This does not authenticate a person.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';

const read = path => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const events = read('stages/ledger.json');
let reviews = 0;
for (const [idx, event] of events.entries()) {
  const { header, answer, channel, checksum } = event;
  assert.equal(checksum, digest([header, answer, channel]));
  if (header.role !== 'reviewer') {
    assert.match(answer.summary, /^DEMO\./);
    continue;
  }
  const name = String(idx + 1).padStart(2, '0') + '-' + header.stage + '.json';
  const packet = read('packets/' + name);
  assert.deepEqual(packet.header, header);
  assert.equal(digest(packet.payload), header.target);
  assert.equal(digest(packet.previous), header.previous);
  reviews++;
}
assert.equal(readdirSync(new URL('packets/', import.meta.url)).length, reviews);
assert.equal(events.length-reviews, 2);
console.log(JSON.stringify({ reviews, matchingPackets: reviews, simulatedProductDecisions: events.length-reviews,
  changeRequests: events.filter(e=>e.answer.verdict==='CHANGES').length }));
