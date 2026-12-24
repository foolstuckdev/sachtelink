import test from 'node:test'; import assert from 'node:assert/strict';
import {summarize, summaryProblem, readable, chunk, summaryJobs} from '../extension/lib/summary.js';
import {setSummary, setNotes, setPage, addText, parseNote} from '../extension/lib/note.js';
import {merge} from '../extension/lib/merge.js';

const fake = ({availability = 'available', quota = 1000, pieces = ['- one', '\n- two'], create, progress = []} = {}) => {
  const asked = [];
  return {asked, api: {
    availability: async () => availability,
    create: create ?? (async ({monitor}) => {
      const listeners = [];
      monitor?.({addEventListener: (_, f) => listeners.push(f)});
      for (const loaded of progress) listeners.forEach((f) => f({loaded}));
      return {inputQuota: quota, measureInputUsage: async (text) => text.length,
        summarize: async (text) => { asked.push(text); return 'short'; },
        summarizeStreaming: async function* (text) { asked.push(text); yield* pieces; }, destroy() {}};
    }),
  }};
};

test('streams the summary as it is written', async () => {
  const seen = [];
  assert.equal(await summarize('text', {api: fake().api, onText: (t) => seen.push(t)}), '- one\n- two');
  assert.deepEqual(seen, ['- one', '- one\n- two']);
});
test('also copes with a stream that repeats everything so far', async () => {
  assert.equal(await summarize('text', {api: fake({pieces: ['- one', '- one\n- two']}).api}), '- one\n- two');
});
test('a long article is summarized in parts, then together', async () => {
  const {api, asked} = fake({quota: 100});
  const stages = [];
  await summarize(Array(8).fill('x'.repeat(40)).join('\n\n'), {api, onStage: (s) => stages.push(s)});
  assert.ok(asked.length > 2);
  assert.ok(asked.every((text) => text.length <= 100));
  assert.ok(stages.some((s) => s.stage === 'read' && s.part === 1 && s.of > 1));
});
test('says how the model download is going, and when it stalls', async () => {
  const stages = [];
  await summarize('t', {api: fake({availability: 'downloadable', progress: [0.25, 1]}).api, onStage: (s) => stages.push(s)});
  assert.deepEqual(stages.filter((s) => s.stage === 'download' && s.loaded !== undefined).map((s) => s.loaded), [0.25, 1]);
  const slow = [];
  const {api} = fake({availability: 'downloading'});
  const real = api.create;
  api.create = async (o) => { await new Promise((r) => setTimeout(r, 30)); return real(o); };
  await summarize('t', {api, onStage: (s) => slow.push(s.stage), stallMs: 5});
  assert.ok(slow.includes('slow'));
});
test('a browser or computer that cannot do it says why', async () => {
  const why = async (options) => summaryProblem(await summarize('t', options).catch((e) => e));
  assert.match((await why({api: undefined})).text, /Chrome 138/);
  const off = await why({api: fake({availability: 'unavailable'}).api});
  assert.match(off.text, /isn't available.*model status/); // No setting is named: not every Chrome has one. // Chrome gives no reason, so none is claimed.
  assert.doesNotMatch(off.text, /computer can't/);
  assert.deepEqual([off.retry, off.status], [true, true]);
});
test('every failure has a short line, and a way on where there is one', () => {
  const say = (name) => summaryProblem(Object.assign(new Error('x'), {name}));
  assert.deepEqual(say('NetworkError'), {text: 'Download failed. Check your connection.', retry: true});
  assert.deepEqual(say('NotAllowedError'), {text: 'Chrome needs a click to start the download.', retry: true});
  assert.deepEqual(say('NotSupportedError'), {text: "Can't summarize this language.", retry: false});
  assert.deepEqual(say('QuotaExceededError'), {text: 'Too long to summarize.', retry: false});
  assert.deepEqual(say('UnknownError'), {text: "Couldn't summarize. Try again.", retry: true});
  assert.equal(say('AbortError'), undefined);
});
test('reads the article as plain words', () => {
  assert.equal(readable('## Title\n\n- **bold** [link](https://a.dev)\n\n![](https://pbs.twimg.com/a.jpg)'), 'Title\n\nbold link');
});
test('splits at paragraphs, and inside one only when it must', () => {
  assert.deepEqual(chunk('aaaa\n\nbbbb\n\ncccc', 10), ['aaaa\n\nbbbb', 'cccc']);
  assert.ok(chunk('word '.repeat(30), 20).every((part) => part.length <= 20));
});
test('the summary is kept in the file, apart from highlights, page and notes', () => {
  let md = setNotes(setPage(addText('---\nurl: "https://a.dev/"\n---\n', 'hi'), 'the page'), 'mine');
  md = setSummary(md, '- point');
  const note = parseNote(addText(setNotes(md, 'changed'), 'more'));
  assert.deepEqual([note.summary, note.page, note.notes, note.highlights], ['- point', 'the page', 'changed', ['hi', 'more']]);
  assert.equal(parseNote(setSummary(md, '- new')).summary, '- new');
});
test('a summary made on one device survives a merge', () => {
  const base = '---\nurl: "https://a.dev/"\n---\n';
  assert.equal(parseNote(merge(base, setSummary(base, '- mine'), setNotes(base, 'theirs'))).summary, '- mine');
  assert.equal(parseNote(merge(base, setNotes(base, 'mine'), setSummary(base, '- theirs'))).summary, '- theirs');
});
test('a summary keeps going when you leave, and can be cancelled', async () => {
  const jobs = summaryJobs();
  let finish;
  jobs.start('a', (report) => new Promise((r) => { finish = r; report({message: 'Summarizing…'}); }));
  assert.equal(jobs.get('a').message, 'Summarizing…');
  const seen = [];
  jobs.watch('a', (state) => seen.push(state));
  finish();
  await new Promise((r) => setTimeout(r));
  assert.equal(seen.at(-1), undefined);
  jobs.start('b', (report, signal) => new Promise((_, no) => signal.addEventListener('abort', () => no(Object.assign(new Error(), {name: 'AbortError'})))));
  jobs.cancel('b');
  await new Promise((r) => setTimeout(r));
  assert.equal(jobs.get('b'), undefined);
  jobs.start('c', async () => { throw Object.assign(new Error(), {name: 'NetworkError'}); });
  await new Promise((r) => setTimeout(r));
  assert.equal(jobs.get('c').failed.retry, true);
});
