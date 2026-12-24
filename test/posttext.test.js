import test from 'node:test'; import assert from 'node:assert/strict';
import {addPostText} from '../extension/lib/library.js';
import {parseNote} from '../extension/lib/note.js';
const note = '---\nurl: "https://x.com/a/status/1"\n---\n\n## Notes\n\nmine\n';
function fake(fetched) {
  const written = [];
  return {written, deps: {getToken: async () => 't', fetchPost: async () => fetched,
    fetch: async (url, init) => { if (init.method === 'PATCH') written.push(init.body); return new Response(note); }}};
}
test('an earlier save can get its post text, keeping your notes', async () => {
  const f = fake('the article');
  await addPostText({id: '1', url: 'https://x.com/a/status/1'}, f.deps);
  assert.equal(parseNote(f.written[0]).page, 'the article');
  assert.equal(parseNote(f.written[0]).notes, 'mine');
});
test('nothing is written when there is no connection or no text', async () => {
  for (const [fetched, why] of [[undefined, /not connected/], ['', /no text/]]) {
    const f = fake(fetched);
    await assert.rejects(addPostText({id: '1', url: 'u'}, f.deps), why);
    assert.equal(f.written.length, 0);
  }
});

import {keptText, forgetText} from '../extension/lib/xpost.js';
const store = (data = {}) => ({data, get: async (k) => ({[k]: data[k]}), set: async (o) => Object.assign(data, o), remove: async (k) => { delete data[k]; }});
test('fetched text is held until Drive has it, so it is paid for once', async () => {
  const s = store();
  let calls = 0;
  const fetchIt = async () => { calls++; return 'words'; };
  assert.equal(await keptText('u', s, fetchIt), 'words');
  assert.equal(await keptText('u', s, fetchIt), 'words');
  assert.equal(calls, 1);
  await forgetText('u', s);
  assert.deepEqual(s.data, {});
});
test('nothing is held when nothing came back', async () => {
  const s = store();
  await keptText('u', s, async () => undefined);
  await keptText('v', s, async () => '');
  assert.deepEqual(s.data, {});
});
