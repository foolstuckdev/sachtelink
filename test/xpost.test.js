import test from 'node:test'; import assert from 'node:assert/strict';
import {isXPost, postText, fetchPost} from '../extension/lib/xpost.js';
import {toMarkdown, buildItem, setPage, parseNote} from '../extension/lib/note.js';
import {handle} from '../extension/background.js';
// Trimmed from a real reply for an X article.
const article = {article: {article_results: {result: {title: 'Training a VAD', content_state: {
  blocks: [
    {type: 'unstyled', text: 'why you should care', entityRanges: []},
    {type: 'header-one', text: 'the data', entityRanges: []},
    {type: 'header-two', text: 'data beat size', entityRanges: []},
    {type: 'unordered-list-item', text: '479 KB', entityRanges: []},
    {type: 'blockquote', text: 'is a human talking?', entityRanges: []},
    {type: 'atomic', text: ' ', entityRanges: [{key: 0}]},
    {type: 'unordered-list-item', text: 'code', entityRanges: [{key: 9, offset: 0, length: 4}]},
  ],
  entityMap: [{key: '0', value: {type: 'DIVIDER', data: {}}}, {key: '9', value: {type: 'LINK', data: {url: 'https://github.com/a/vad'}}}],
}}}}, legacy: {full_text: 'https://t.co/x'}};
const reply = (data) => new Response(JSON.stringify({success: true, data: {alexandria: [{data}]}}));
test('only single posts and articles are looked up', () => {
  assert.ok(isXPost('https://x.com/a/status/1?s=20'));
  for (const u of ['https://x.com/home', 'https://x.com/a', 'https://a.dev/a/status/1', 'nonsense']) assert.ok(!isXPost(u), u);
});
test('an article becomes Markdown with its headings and links', () => {
  assert.equal(postText(article), 'why you should care\n\n# the data\n\n## data beat size\n\n- 479 KB\n\n> is a human talking?\n\n---\n\n- [code](https://github.com/a/vad)');
});
test('headings stay headings inside a note', () => {
  const md = setPage(toMarkdown(buildItem({pageUrl: 'https://x.com/a/status/1', tabTitle: 'T'}, new Date())), postText(article));
  assert.match(parseNote(md).page, /^# the data$/m);
});
test('a long post and a short post give their words', () => {
  assert.equal(postText({note_tweet: {note_tweet_results: {result: {text: 'long one'}}}, legacy: {full_text: 'long…'}}), 'long one');
  assert.equal(postText({legacy: {full_text: 'short'}}), 'short');
  assert.equal(postText({legacy: {full_text: 'https://t.co/abc'}}), '');
});
test('sends the key and only the bare post link', async () => {
  let sent;
  const text = await fetchPost('https://x.com/a/status/1?s=20&t=abc', 'fc-key', async (url, init) => { sent = {url, ...init}; return reply({legacy: {full_text: 'hi'}}); });
  assert.equal(text, 'hi');
  assert.equal(sent.url, 'https://api.firecrawl.dev/v2/scrape');
  assert.equal(sent.headers.Authorization, 'Bearer fc-key');
  assert.deepEqual(JSON.parse(sent.body), {alexandria: {provider: 'scrapecreators', capability: 'x/post', options: {url: 'https://x.com/a/status/1', cache_max_age: '30d'}}});
});
test('failures say why', async () => {
  const run = (res) => fetchPost('https://x.com/a/status/1', 'k', async () => res);
  await assert.rejects(run(new Response('{"success":false,"error":"Unauthorized"}', {status: 401})), /Firecrawl: 401 Unauthorized/);
  await assert.rejects(run(new Response('{"success":true,"data":{"alexandria":[{"error":{"message":"not found"}}]}}')), /Firecrawl: not found/);
});
function deps(fetchPostText) {
  const saved = [], notes = [], asked = [];
  return {saved, notes, asked, progress: async () => {}, remember: async () => {}, now: () => new Date(), readPage: async () => assert.fail('read an X page'),
    fetchPost: async (url) => { asked.push(url); return fetchPostText(); },
    save: async (f) => { saved.push(f); return {id: '1'}; }, notify: async (title, message) => { notes.push({title, message}); }};
}
test('right-clicking a post link fetches its text', async () => {
  const d = deps(() => 'the article');
  await handle({linkUrl: 'https://x.com/a/status/1', pageUrl: 'https://x.com/home'}, {id: 1}, d);
  assert.deepEqual(d.asked, ['https://x.com/a/status/1']);
  assert.equal(parseNote(d.saved[0].content).page, 'the article');
});
test('a failed lookup still saves the link and says so', async () => {
  const d = deps(() => { throw new Error('Firecrawl: 402 out of credits'); });
  await handle({pageUrl: 'https://x.com/a/status/1'}, {id: 1, title: 'T'}, d);
  assert.equal(d.saved.length, 1);
  assert.equal(d.notes.at(-1).title, 'Saved to Satchelink');
  assert.match(d.notes.at(-1).message, /\(link only\. Out of Firecrawl credits\.\)/);
});
test('without a connection the status points to Settings', async () => {
  const d = deps(() => undefined);
  await handle({pageUrl: 'https://x.com/a/status/1'}, {id: 1, title: 'T'}, d);
  assert.match(d.notes.at(-1).message, /link only: turn on full text in Settings/);
});
test('everything lives in the side panel: no other pages', async () => {
  const {readFileSync, readdirSync} = await import('node:fs');
  const root = new URL('../extension/', import.meta.url);
  assert.deepEqual(readdirSync(root).filter((f) => f.endsWith('.html')), ['panel.html']);
  assert.equal(JSON.parse(readFileSync(new URL('manifest.json', root))).options_ui, undefined);
  assert.doesNotMatch(readFileSync(new URL('background.js', root), 'utf8') + readFileSync(new URL('panel.js', root), 'utf8'), /openOptionsPage/);
});
