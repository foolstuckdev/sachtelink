import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {site, dayLabel, meta, blocks, search, friendly, unsavable} from '../extension/lib/ui.js';
import {autosave} from '../extension/lib/draft.js';
import {parseNote} from '../extension/lib/note.js';
import {describe, exportAll, removeCopies} from '../extension/lib/library.js';
import {restoreSave} from '../extension/lib/drive.js';
import {saving, saved, failed, view} from '../extension/lib/state.js';

test('a row says where it came from and what was kept', () => {
  assert.equal(site('https://www.a.dev/x'), 'a.dev');
  assert.equal(site(''), '');
  assert.equal(meta({url: 'https://a.dev/', has: {}}, '22:10'), 'a.dev · 22:10 · link only');
  assert.equal(meta({url: 'https://a.dev/', has: {page: true, notes: true}}, '22:10'), 'a.dev · 22:10 · text · notes');
  assert.equal(meta({url: 'https://a.dev/'}, '22:10'), 'a.dev · 22:10');
});
test('days are named the way people say them', () => {
  const now = new Date(2026, 11, 24, 12);
  assert.equal(dayLabel(new Date(2026, 11, 24, 0, 5), now), 'Today');
  assert.equal(dayLabel(new Date(2026, 11, 23, 23, 59), now), 'Yesterday');
  assert.match(dayLabel(new Date(2026, 11, 3), now), /3/);
  assert.match(dayLabel(new Date(2025, 0, 3), now), /2025/);
});
test('page text shows headings and lists without the marks', () => {
  assert.deepEqual(blocks('# One\n\nwords\nmore\n\n- a\n- b\n\\## Notes'), [
    {type: 'h', level: 1, text: 'One'}, {type: 'p', text: 'words\nmore'}, {type: 'li', ordered: false, text: 'a'}, {type: 'li', ordered: false, text: 'b'}, {type: 'p', text: '## Notes'},
  ]);
});
test('search looks in the title and the link, every word', () => {
  const list = [{title: 'Training a VAD', url: 'https://x.com/a'}, {title: 'Paywall', url: 'https://a.dev/vad'}];
  assert.equal(search(list, 'vad').length, 2);
  assert.deepEqual(search(list, ' VAD x.com '), [list[0]]);
  assert.equal(search(list, '').length, 2);
});
test('errors name the problem and what to do', () => {
  assert.deepEqual(friendly(new Error('OAuth2 not granted or revoked.')), {text: "You're signed out of Google.", action: 'signin'});
  assert.equal(friendly(new Error('Google Drive: 401 Invalid Credentials')).action, 'signin');
  assert.match(friendly(new TypeError('Failed to fetch')).text, /connection/);
  assert.match(friendly(new Error('Google Drive: 500 boom')).text, /500/);
});
test('pages that cannot be saved say why', () => {
  assert.equal(unsavable('https://a.dev/'), '');
  assert.match(unsavable('chrome://extensions'), /can't be saved/);
  assert.match(unsavable('https://x.com/home'), /post's time/);
});
test('highlights stay separate', () => {
  assert.deepEqual(parseNote('<https://a.dev/>\n\n> one\n> still one\n\n> two\n').highlights, ['one\nstill one', 'two']);
});
test('a changed note is read again and export reports progress', async () => {
  let body = '---\nurl: "https://a.dev/"\n---\n';
  let reads = 0;
  const deps = {getToken: async () => 't', fetch: async () => { reads++; return new Response(body); }};
  const cache = {};
  const file = {id: '1', name: 'n.md', modifiedTime: 'a'};
  assert.equal((await describe([file], cache, deps))[0].has.notes, false);
  await describe([file], cache, deps);
  assert.equal(reads, 1);
  body += '\n## Notes\n\nwhy\n';
  assert.equal((await describe([{...file, modifiedTime: 'b'}], cache, deps))[0].has.notes, true);
  const seen = [];
  await exportAll([file, file], deps, (n) => seen.push(n));
  assert.deepEqual(seen, [1, 2]);
  assert.equal(await removeCopies([{id: '1', url: 'https://a.dev/'}, {id: '2', url: 'https://a.dev/'}],
    {...deps, fetch: async () => new Response(body)}), 1);
});
test('undo takes a save back out of the trash', async () => {
  let sent;
  await restoreSave('1', {getToken: async () => 't', fetch: async (url, init) => { sent = init; return new Response('{}'); }});
  assert.deepEqual(JSON.parse(sent.body), {trashed: false});
});
const store = (data = {}) => ({data, get: async (k) => ({[k]: data[k]}), set: async (o) => Object.assign(data, o), remove: async (k) => { delete data[k]; }});
test('typing is kept at once and sent to Drive on flush', async () => {
  const storage = store(), written = [], states = [];
  const a = autosave({id: '1', storage, delay: 10_000, write: async (t) => written.push(t), onState: (s) => states.push(s)});
  await a.change('he');
  await a.change('hello');
  assert.equal(storage.data['draft:1'], 'hello');
  await a.flush();
  await a.flush();
  assert.deepEqual(written, ['hello']);
  assert.equal(storage.data['draft:1'], undefined);
  assert.equal(states.at(-1), 'saved');
});
test('typing alone reaches Drive after a pause', async () => {
  const written = [];
  const a = autosave({id: '1', storage: store(), delay: 5, write: async (t) => written.push(t), onState() {}});
  await a.change('x');
  await new Promise((r) => setTimeout(r, 30));
  assert.deepEqual(written, ['x']);
});
test('a failed write keeps the draft', async () => {
  const storage = store(), states = [];
  const a = autosave({id: '1', storage, delay: 10_000, write: async () => { throw new Error('offline'); }, onState: (s) => states.push(s)});
  await a.change('keep me');
  await a.flush();
  assert.equal(storage.data['draft:1'], 'keep me');
  assert.equal(states.at(-1), 'failed');
});
test('a status belongs to its own tab and a success fades', () => {
  const item = {title: 't', url: 'https://a.dev/1'};
  const s = saved({}, item, {}, 1000, 'https://a.dev/1');
  assert.equal(view(s, 'https://a.dev/1', 2000).status, '✓ Saved: t');
  assert.equal(view(s, 'https://a.dev/1', 20_000).status, '');
  assert.equal(view(s, 'https://b.dev/', 2000).status, '');
  const busy = saving({}, 'Saving', 1000, 'https://a.dev/1');
  assert.equal(view(busy, 'https://b.dev/', 2000).busy, false);
  assert.equal(saving(busy, 'Uploading', 1500).status.from, 'https://a.dev/1');
  assert.equal(view(failed({}, 'x', 1, 'https://a.dev/1'), 'https://b.dev/', 2).status, '');
});
test('keyboard shortcuts open the panel and save', () => {
  const m = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
  assert.ok(m.commands._execute_action);
  assert.ok(m.commands['save-page']);
});
