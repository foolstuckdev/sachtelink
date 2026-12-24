import test from 'node:test'; import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {embedImages, fetchPost, keptText} from '../extension/lib/xpost.js';
import {blocks} from '../extension/lib/ui.js';
const png = (size = 3) => new Response(new Uint8Array(size).fill(1), {headers: {'Content-Type': 'image/png'}});
const A = 'https://pbs.twimg.com/media/a.png', B = 'https://pbs.twimg.com/media/b.png';
test('images are copied into the text, data at the bottom', async () => {
  const out = await embedImages(`top\n\n![](${A})\n\nend`, async () => png());
  assert.equal(out, 'top\n\n![][img1]\n\nend\n\n[img1]: data:image/png;base64,AQEB');
  assert.deepEqual(blocks(out).map((b) => b.type), ['p', 'img', 'p']);
  assert.equal(blocks(out)[1].src, 'data:image/png;base64,AQEB');
});
test('an image that cannot be copied stays as its link', async () => {
  const replies = [() => { throw new Error('offline'); }, () => new Response('no', {status: 404}), () => new Response('<html>', {headers: {'Content-Type': 'text/html'}})];
  for (const reply of replies) assert.equal(await embedImages(`![](${A})`, async () => reply()), `![](${A})`);
});
test('only X images are downloaded, and a very large set is cut off', async () => {
  assert.equal(await embedImages('![](https://evil.dev/x.png)', async () => assert.fail()), '![](https://evil.dev/x.png)');
  const out = await embedImages(`![](${A})\n\n![](${B})`, async () => png(2_000_000));
  assert.match(out, /^!\[\]\[img1\]\n\n!\[\]\(https:\/\/pbs\.twimg\.com\/media\/b\.png\)/);
});
test('a fetched post arrives with its pictures', async () => {
  const post = {legacy: {full_text: 'hi', extended_entities: {media: [{type: 'photo', media_url_https: A}]}}};
  const out = await fetchPost('https://x.com/a/status/1', 'k', async (url) => (url === A ? png() : new Response(JSON.stringify({data: {alexandria: [{data: post}]}}))));
  assert.match(out, /\[img1\]: data:image\/png/);
});
test('text too big to hold locally is still returned', async () => {
  const storage = {get: async () => ({}), set: async () => { throw new Error('quota'); }};
  assert.equal(await keptText('u', storage, async () => 'big'), 'big');
});
test('the extension may download X images', () => {
  const m = JSON.parse(readFileSync(new URL('../extension/manifest.json', import.meta.url)));
  assert.ok(m.host_permissions.includes('https://pbs.twimg.com/*'));
});
