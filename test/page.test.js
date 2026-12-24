import test from 'node:test'; import assert from 'node:assert/strict';
import {buildItem, toMarkdown, parseNote, setPage, addText, setNotes, wantsPageText} from '../extension/lib/note.js';
import {saveNote, removeCopies} from '../extension/lib/library.js';
import {handle} from '../extension/background.js';
const note = () => toMarkdown(buildItem({pageUrl: 'https://a.dev/', tabTitle: 'T'}, new Date(2026, 11, 24)));
const ok = (body) => new Response(typeof body === 'string' ? body : JSON.stringify(body));
function fake(...responses) {
  const calls = [];
  return {calls, deps: {getToken: async () => 't', dropToken: async () => {},
    fetch: async (url, init) => { calls.push({url: String(url), method: init.method ?? 'GET', body: init.body}); return responses.shift(); }}};
}
test('page text is kept apart from highlights and notes, whatever it contains', () => {
  const page = 'Intro\n\n## Notes\n> a quote on the page\nurl: "x"';
  const md = setNotes(addText(setPage(note(), page), 'mine'), 'my note');
  const n = parseNote(md);
  assert.equal(n.text, 'mine');
  assert.equal(n.notes, 'my note');
  assert.equal(n.url, 'https://a.dev/');
  assert.match(n.page, /^Intro\n\n\\## Notes\n> a quote on the page/);
  assert.equal(setPage(md, page), md);
});
test('page text is never taken from X', () => {
  assert.ok(wantsPageText('https://a.dev/post'));
  for (const u of ['https://x.com/a/status/1', 'https://mobile.twitter.com/a/status/1', 'chrome://extensions', undefined]) assert.ok(!wantsPageText(u), u);
});
test('a saved page whose text is unchanged is not written again', async () => {
  const old = setPage(note(), 'body');
  const f = fake(ok({files: [{id: '1'}]}), ok(old), ok(old));
  assert.deepEqual(await saveNote({url: 'https://a.dev/', text: '', page: 'body'}, {}, f.deps), {id: '1', existing: true, updated: false});
  assert.ok(f.calls.every((c) => c.method === 'GET'));
});
test('a saved link gains its page text', async () => {
  const f = fake(ok({files: [{id: '1'}]}), ok(note()), ok(note()), ok({id: '1'}));
  assert.equal((await saveNote({url: 'https://a.dev/', text: '', page: 'body'}, {}, f.deps)).updated, true);
  assert.equal(parseNote(f.calls.at(-1).body).page, 'body');
});
test('a copy with page text the kept one lacks survives', async () => {
  const list = [{id: '1', url: 'https://a.dev/'}, {id: '2', url: 'https://a.dev/'}];
  const f = fake(ok(note()), ok(setPage(note(), 'only here')));
  assert.equal(await removeCopies(list, f.deps), 0);
});
function deps(result) {
  const saved = [], notes = [], read = [];
  return {saved, notes, read, progress: async () => {}, remember: async () => {}, now: () => new Date(2026, 11, 24),
    fetchPost: async () => '',
    readPage: async (id) => { read.push(id); return 'body'; },
    save: async (f) => { saved.push(f); return result; }, notify: async (title, message) => { notes.push(message); }};
}
test('saving a page takes its text', async () => {
  const d = deps({id: '1'});
  await handle({pageUrl: 'https://a.dev/'}, {id: 7, title: 'T'}, d);
  assert.deepEqual(d.read, [7]);
  assert.equal(parseNote(d.saved[0].content).page, 'body');
  assert.equal(d.saved[0].page, 'body');
});
test('saving a link or an X post reads no page', async () => {
  const d = deps({id: '1'});
  await handle({linkUrl: 'https://a.dev/other', pageUrl: 'https://a.dev/'}, {id: 7}, d);
  await handle({pageUrl: 'https://x.com/a/status/1'}, {id: 7}, d);
  assert.deepEqual(d.read, []);
});
test('the message says whether anything changed', async () => {
  for (const [result, message] of [[{existing: true, updated: false}, 'Already saved: T'], [{existing: true, updated: true}, 'Updated: T']]) {
    const d = deps(result);
    await handle({pageUrl: 'https://a.dev/'}, {id: 1, title: 'T'}, d);
    assert.equal(d.notes.at(-1), message);
  }
});
