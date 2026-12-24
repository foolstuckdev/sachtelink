import test from 'node:test'; import assert from 'node:assert/strict';
import {starters, followUps, offer} from '../extension/lib/suggest.js';

const api = (reply, seen = {}) => ({availability: async () => 'available', create: async () => ({
  contextWindow: 6000, contextUsage: 0, measureContextUsage: async (t) => t.length,
  prompt: async (text, options) => { Object.assign(seen, {text, options}); if (reply instanceof Error) throw reply; return reply; }, destroy() {}})});

test('three starting points, with Summarize until there is a summary', () => {
  assert.deepEqual(starters({summarized: false}).map((s) => s.label), ['Summarize', 'What are the key numbers?', 'Explain this simply']);
  assert.ok(!starters({summarized: true}).some((s) => s.summarize));
  assert.equal(starters({summarized: true}).length, 3);
});
test('follow-ups are asked for in a fixed shape, then cleaned', async () => {
  const seen = {};
  const got = await followUps({article: 'a', question: 'q', answer: 'x', asked: ['How fast is it?'],
    api: api(JSON.stringify(['how fast is it?', ' What data was used? ', 'What data was used?', 'ok', 'Which [languages](https://bad.dev) work?', 'And a fourth one here?', 'A fifth one here?']), seen)});
  assert.deepEqual(got, ['What data was used?', 'Which languages work?', 'And a fourth one here?']);
  assert.equal(seen.options.responseConstraint.type, 'array');
});
test('if they cannot be made there are none, quietly', async () => {
  for (const reply of [new Error('x'), 'not json', '{"a":1}']) assert.deepEqual(await followUps({article: 'a', question: 'q', answer: 'x', api: api(reply)}), []);
});
test('what is offered: the new ones, else the starters not yet asked', () => {
  assert.deepEqual(offer({summarized: false, next: ['One question?', 'Two question?', 'Three question?']}).map((s) => s.label), ['Summarize', 'One question?', 'Two question?']);
  assert.deepEqual(offer({summarized: true, next: [], asked: ['Explain this simply']}).map((s) => s.label), ['What are the key numbers?', 'What should I remember?']);
});
