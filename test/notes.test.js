import test from 'node:test'; import assert from 'node:assert/strict';
import {buildItem, toMarkdown, parseNote, cleanTitle, addText, setNotes, sameLink} from '../extension/lib/note.js';
import {saveNote, removeCopies, extraCopies} from '../extension/lib/library.js';
const note = (text = '', url = 'https://a.dev/') => toMarkdown(buildItem({pageUrl: url, tabTitle: 'T', selectionText: text}, new Date(2026, 11, 24)));
const ok = (body) => new Response(typeof body === 'string' ? body : JSON.stringify(body));
function fake(...responses) {
  const calls = [];
  return {calls, deps: {getToken: async () => 't', dropToken: async () => {},
    fetch: async (url, init) => { calls.push({url: String(url), method: init.method ?? 'GET', body: init.body}); return responses.shift(); }}};
}
test('tab titles lose the unread count and the X wrapping', () => {
  assert.equal(cleanTitle('(8) anshul on X: "training a VAD (no GPUs)" / X'), 'anshul: training a VAD (no GPUs)');
  assert.equal(cleanTitle('(2) Inbox'), 'Inbox');
  assert.equal(cleanTitle('A guide / X'), 'A guide');
  assert.equal(cleanTitle('2026 (8) things'), '2026 (8) things');
});
test('the same post is recognised with tracking on the link', () => {
  assert.ok(sameLink('https://x.com/a/status/1?s=20', 'https://x.com/a/status/1'));
  assert.ok(!sameLink('https://a.dev/?p=1', 'https://a.dev/?p=2'));
  assert.ok(!sameLink('', ''));
});
test('highlights and notes are added without losing each other', () => {
  let md = setNotes(note('first'), 'pasted\n\n> not a highlight');
  md = addText(md, 'second');
  assert.equal(parseNote(md).text, 'first\nsecond');
  assert.equal(parseNote(md).notes, 'pasted\n\n> not a highlight');
  assert.equal(addText(md, 'second'), md);
  assert.equal(parseNote(setNotes(md, '')).notes, '');
  assert.equal(parseNote(setNotes(md, 'new')).notes, 'new');
});
test('a new link makes a new note', async () => {
  const f = fake(ok({files: []}), ok({files: [{id: 'd'}]}), ok({id: 'f1'}));
  const result = await saveNote({name: 'a.md', content: note(), url: 'https://a.dev/', text: ''}, {}, f.deps);
  assert.deepEqual(result, {id: 'f1', folderId: 'd'});
});
test('a saved link is updated, not copied', async () => {
  const f = fake(ok({files: [{id: '1', name: 'a.md'}]}), ok(note('old')), ok(note('old')), ok({id: '1'}));
  const result = await saveNote({url: 'https://a.dev/', text: 'new'}, {}, f.deps);
  assert.deepEqual(result, {id: '1', existing: true, updated: true});
  assert.equal(f.calls.at(-1).method, 'PATCH');
  assert.equal(parseNote(f.calls.at(-1).body).text, 'old\nnew');
});
test('saving again with nothing new writes nothing', async () => {
  const f = fake(ok({files: [{id: '1', name: 'a.md'}]}), ok(note('old')), ok(note('old')));
  await saveNote({url: 'https://a.dev/', text: ''}, {}, f.deps);
  assert.ok(f.calls.every((c) => c.method === 'GET'));
});
test('extra copies go to trash, but never one holding something unique', async () => {
  const list = [{id: '1', url: 'https://a.dev/'}, {id: '2', url: 'https://a.dev/'}, {id: '3', url: 'https://a.dev/'}, {id: '4', url: 'https://b.dev/'}];
  assert.deepEqual(extraCopies(list).map((x) => x.id), ['2', '3']);
  const f = fake(ok(note()), ok(note()), ok({}), ok(note('only here')));
  assert.equal(await removeCopies(list, f.deps), 1);
  assert.deepEqual(f.calls.filter((c) => c.method === 'PATCH').map((c) => c.url.split('/').pop()), ['2']);
});
