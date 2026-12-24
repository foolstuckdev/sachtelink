import test from 'node:test'; import assert from 'node:assert/strict';
import {plainAnswer} from '../extension/lib/ask.js';
import {summarize} from '../extension/lib/summary.js';
import {parseNote, setSummary, setPage, setNotes} from '../extension/lib/note.js';
import {blocks} from '../extension/lib/ui.js';
import {readAloud} from '../extension/lib/reader.js';

const head = '---\nurl: "https://a.dev/"\n---\n';
const calls = /!\[|\]\(|:\/\/|<[a-z/!]/i; // Anything a Markdown reader could fetch or follow.

test('no rearrangement of an answer leaves something that can call out', () => {
  for (const bad of ['![a]<https://x>(http<https://x>s://evil.example/p?d=1)', '[l]<https://x>(https:<https://x>//evil.example)',
    '![a](//evil.example/x)', '<img src=//evil.example/x>', '[a]: https://evil.example\n![b][a]']) {
    assert.doesNotMatch(plainAnswer(bad), calls, bad);
  }
  assert.equal(plainAnswer('p < 0.05 and x > 2'), 'p < 0.05 and x > 2');
});
test('a summary is cleaned the same way, while it streams and after', async () => {
  const seen = [];
  const api = {availability: async () => 'available', create: async () => ({inputQuota: 1e6, measureInputUsage: async () => 1, destroy() {},
    summarizeStreaming: async function* () { yield '- ![x](https://evil.example/s) [this](https://evil.example)'; }})};
  const out = await summarize('t', {api, onText: (t) => seen.push(t)});
  assert.doesNotMatch(out, calls);
  assert.doesNotMatch(seen.join(), calls);
});
test('a marker in the page or a summary is only text', () => {
  const page = 'HEAD of article\n\n<!-- satchelink:page -->\n\n<!-- satchelink:summary -->\n\nTAIL';
  let md = setPage(setSummary(head, '- sum\n<!-- satchelink:page -->\nmore'), page);
  let note = parseNote(md);
  assert.match(note.summary, /^- sum[\s\S]*more$/);
  assert.match(note.page, /HEAD of article[\s\S]*TAIL/);
  note = parseNote(setSummary(md, '- new'));
  assert.equal(note.summary, '- new');
  assert.match(note.page, /HEAD of article[\s\S]*TAIL/);
  assert.equal(blocks('\\<!-- satchelink:page -->')[0].text, '<!-- satchelink:page -->');
});
test('a page saved before markers were escaped is not split', () => {
  const old = `${head}\n<!-- satchelink:page -->\n\nHEAD\n<!-- satchelink:page -->\nTAIL\n`;
  assert.match(parseNote(setSummary(old, '- s')).page, /HEAD[\s\S]*TAIL/);
  assert.equal(parseNote(setSummary(old, '- s')).summary, '- s');
});
test('a file with Windows line endings keeps its parts apart', () => {
  const crlf = setNotes(head, 'old notes').replace(/\n/g, '\r\n');
  const note = parseNote(setSummary(crlf, '- s'));
  assert.deepEqual([note.notes, note.summary], ['old notes', '- s']);
});

function speaker() {
  const spoken = [];
  let ready;
  let voices = [];
  globalThis.speechSynthesis = {getVoices: () => voices, addEventListener: (_, f) => { ready = f; }, speak: (u) => spoken.push(u), cancel() {}};
  globalThis.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  const node = () => ({addEventListener() {}, classList: {toggle() {}}, scrollIntoView() {}});
  const bar = {hidden: true, replaceChildren() {}};
  const reading = readAloud({bar, make: node, tool: node, icons: {}, toast() {}, storage: {get: async () => ({}), set: async () => {}}});
  const load = async () => { voices = [{name: 'v', lang: navigator.language, localService: true}]; ready(); await new Promise((r) => setTimeout(r, 5)); };
  return {reading, bar, spoken, load};
}
const words = (...texts) => texts.map((textContent) => ({textContent, classList: {toggle() {}}, scrollIntoView() {}}));

test('leaving before the voices arrive means nothing is read', async () => {
  const {reading, bar, spoken, load} = speaker();
  const started = reading.start(words('one'), 'article', {});
  reading.stop();
  await load();
  await started;
  assert.deepEqual([spoken.length, bar.hidden], [0, true]);
});
test('a second tap before the voices arrive cancels, and never makes two readers', async () => {
  const {reading, spoken, load} = speaker();
  const control = {};
  const first = reading.start(words('one'), 'article', control);
  const second = reading.start(words('one'), 'article', control);
  await load();
  await Promise.all([first, second]);
  assert.equal(spoken.length, 0);
});
