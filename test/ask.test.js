import test from 'node:test'; import assert from 'node:assert/strict';
import {relevant, answer, askProblem, plainAnswer, readiness} from '../extension/lib/ask.js';
import {addAnswer, parseNote, setNotes} from '../extension/lib/note.js';

const fake = ({window = 4000, availability = 'available', pieces = ['It ', 'does.']} = {}) => {
  const seen = {prompts: [], destroyed: 0};
  return {seen, api: {
    availability: async () => availability,
    create: async (options) => {
      seen.options = options;
      return {contextWindow: window, contextUsage: 100, measureContextUsage: async (t) => t.length,
        promptStreaming: async function* (t) { seen.prompts.push(t); yield* pieces; }, destroy: () => seen.destroyed++};
    },
  }};
};
const long = [`The intro ${'a '.repeat(300)}`, `Latency is 20 milliseconds ${'b '.repeat(300)}`, `Training used a macbook ${'c '.repeat(300)}`].join('\n\n');

test('a short article goes in whole', async () => {
  const {api, seen} = fake();
  assert.equal(await answer('Why?', {article: 'The whole piece.', api}), 'It does.');
  assert.match(seen.prompts[0], /The whole piece\.[\s\S]*Why\?/);
  assert.match(seen.options.initialPrompts[0].content, /only the article/);
  assert.equal(seen.destroyed, 1);
});
test('a long one sends the parts that match, in order, within what fits', async () => {
  const {api, seen} = fake({window: 2000});
  await answer('what is the latency in milliseconds?', {article: long, api});
  assert.match(seen.prompts[0], /Latency is 20/);
  assert.doesNotMatch(seen.prompts[0], /Training used/);
  assert.ok(seen.prompts[0].length <= 2000 - 100 - 500);
});
test('a follow-up carries the earlier turns, and finds its subject in them', async () => {
  const {api, seen} = fake({window: 2400});
  await answer('why?', {article: long, api, history: [{question: 'how was training done on the macbook', answer: 'Locally.'}]});
  assert.match(seen.prompts[0], /Training used a macbook/);
  assert.match(seen.prompts[0], /Locally\./);
});
test('the matching parts come with the opening', () => {
  assert.deepEqual(relevant('zebra', ['open', 'other', 'a zebra'], 12), ['open', 'a zebra']);
});
test('streams as it writes', async () => {
  const got = [];
  await answer('q', {article: 'a', api: fake().api, onText: (t) => got.push(t)});
  assert.deepEqual(got, ['It ', 'It does.']);
});
test('unavailable and empty answers say so', async () => {
  const why = async (options) => askProblem(await answer('q', {article: 'a', ...options}).catch((e) => e));
  assert.match((await why({api: fake({availability: 'unavailable'}).api})).text, /On-device AI/);
  assert.equal((await why({api: fake({pieces: []}).api})).text, 'Got an empty answer.');
  assert.equal(askProblem(Object.assign(new Error(), {name: 'UnknownError'})).text, "Couldn't answer. Try again.");
  assert.equal(askProblem(Object.assign(new Error(), {name: 'QuotaExceededError'})).text, "That's too long. Ask something shorter.");
  assert.equal(askProblem(Object.assign(new Error(), {name: 'AbortError'})), undefined);
});
test('an answer cannot carry links or pictures out', () => {
  assert.equal(plainAnswer('see ![x](https://bad.dev/?q=1) [here](https://bad.dev) <https://bad.dev>'), 'see  here ');
});
test('an answer can be kept in your note, under what you wrote', () => {
  const md = setNotes('---\nurl: "https://a.dev/"\n---\n', 'mine');
  assert.equal(parseNote(addAnswer(md, 'Why?', '## Notes\nBecause.')).notes, 'mine\n\nQ: Why?\nNotes\nBecause.');
});
test('says when only parts of the article were read', async () => {
  const stages = [];
  await answer('latency?', {article: long, api: fake({window: 2000}).api, onStage: (s) => stages.push(s.stage)});
  assert.ok(stages.includes('parts'));
});
test('knows before you ask whether it can answer at all', async () => {
  assert.equal((await readiness(undefined)).text, 'Needs Chrome 138 or later on a computer.');
  assert.equal((await readiness(fake({availability: 'unavailable'}).api)).setup, true);
  assert.equal(await readiness(fake({availability: 'downloadable'}).api), undefined);
});
