import test from 'node:test'; import assert from 'node:assert/strict';
import {buildItem, toMarkdown, parseNote} from '../extension/lib/note.js';
import {listSaves, readSave, trashSave} from '../extension/lib/drive.js';
import {describe, exportAll} from '../extension/lib/library.js';
const ok = (body) => new Response(typeof body === 'string' ? body : JSON.stringify(body));
function fake(...responses) {
  const calls = [];
  return {calls, deps: {getToken: async () => 't', dropToken: async () => {},
    fetch: async (url, init) => { calls.push({url: decodeURIComponent(String(url).replace(/\+/g, ' ')), ...init}); return responses.shift(); }}};
}
test('a saved note can be read back', () => {
  const md = toMarkdown(buildItem({pageUrl: 'https://a.dev/x', tabTitle: 'A: "b"', selectionText: 'one two'}, new Date(2026, 11, 24)));
  const n = parseNote(md);
  assert.equal(n.title, 'A: "b"');
  assert.equal(n.url, 'https://a.dev/x');
  assert.equal(n.text, 'one two');
});
test('an edited or foreign file still reads', () => {
  assert.deepEqual(parseNote('just words'), {title: '', url: '', saved: '', text: '', highlights: [], page: '', notes: '', summary: ''});
  assert.equal(parseNote('---\nurl: "javascript:alert(1)"\n---\n').url, '');
});
test('lists every page, newest first, without trashed files', async () => {
  const f = fake(ok({files: [{id: '2'}], nextPageToken: 'n'}), ok({files: [{id: '1'}]}));
  assert.deepEqual((await listSaves(f.deps)).map((x) => x.id), ['2', '1']);
  assert.match(f.calls[0].url, /trashed=false.*|orderBy=createdTime desc/);
  assert.match(f.calls[1].url, /pageToken=n/);
});
test('reads one note', async () => {
  const f = fake(ok('# hi'));
  assert.equal(await readSave('a b', f.deps), '# hi');
  assert.match(f.calls[0].url, /alt=media/);
});
test('delete moves to trash, never deletes for good', async () => {
  const f = fake(ok({id: '1'}));
  await trashSave('1', f.deps);
  assert.equal(f.calls[0].method, 'PATCH');
  assert.deepEqual(JSON.parse(f.calls[0].body), {trashed: true});
});
test('titles come from the note and are only fetched once', async () => {
  const f = fake(ok('---\ntitle: "Real"\nurl: "https://a.dev/"\n---\n'));
  const files = [{id: '1', name: '2026-12-24-real.md'}];
  const cache = {};
  assert.equal((await describe(files, cache, f.deps))[0].title, 'Real');
  assert.equal((await describe(files, cache, f.deps))[0].url, 'https://a.dev/');
  assert.equal(f.calls.length, 1);
});
test('a note that cannot be read is still listed by name', async () => {
  const f = fake(new Response('{}', {status: 500}));
  assert.equal((await describe([{id: '1', name: 'n.md'}], {}, f.deps))[0].title, 'n.md');
});
test('export joins every note', async () => {
  const f = fake(ok('# one'), ok('# two'));
  assert.equal(await exportAll([{id: '1'}, {id: '2'}], f.deps), '# one\n\n# two\n');
});
