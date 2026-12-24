import test from 'node:test'; import assert from 'node:assert/strict';
import {buildItem, fileName, toMarkdown} from '../extension/lib/note.js';
const now = new Date(2026, 11, 24, 12);
test('link wins over page', () => {
  const i = buildItem({linkUrl:'https://x.com/luhsnaa/status/1', pageUrl:'https://x.com/i/history', tabTitle:'History'}, now);
  assert.equal(i.url, 'https://x.com/luhsnaa/status/1');
  assert.equal(i.title, 'Post by @luhsnaa on X');
});
test('other links are named after host and last segment', () => {
  assert.equal(buildItem({linkUrl:'https://a.dev/guides/vad/', tabTitle:'Home'}, now).title, 'a.dev vad');
});
test('X list pages are refused', () => {
  for (const p of ['i/history','home','i/bookmarks'])
    assert.throws(() => buildItem({pageUrl:`https://x.com/${p}`}, now), /post's time/);
});
test('non-web addresses are refused', () => {
  for (const u of ['chrome://extensions','file:///etc/hosts',undefined])
    assert.throws(() => buildItem({pageUrl:u}, now), /can't be saved/);
});
test('file name is safe and short', () => {
  const n = fileName(buildItem({pageUrl:'https://a.dev/', tabTitle:'Train a VAD / on Mac\n🎤 '.repeat(20)}, now));
  assert.match(n, /^2026-12-24-train-a-vad-on-mac-[a-z0-9-]*\.md$/);
  assert.ok(n.length <= 74);
});
test('a title with no letters still gets a name', () => {
  assert.equal(fileName(buildItem({pageUrl:'https://a.dev/', tabTitle:'🎤'}, now)), '2026-12-24-untitled.md');
});
test('markdown carries title, link, date and quoted text', () => {
  const md = toMarkdown(buildItem({pageUrl:'https://a.dev/', tabTitle:'A: "b"', selectionText:'one\ntwo'}, now));
  for (const s of ['title: "A: \\"b\\""', 'url: "https://a.dev/"', 'saved: ', '# A: "b"', '> one\n> two'])
    assert.ok(md.includes(s), s);
});
test('on X only a post or article is saved without a link', () => {
  for (const u of ['https://x.com/search?q=vad', 'https://x.com/explore', 'https://x.com/notifications',
    'https://x.com/i/lists/5', 'https://x.com/luhsnaa', 'https://mobile.x.com/home', 'https://www.twitter.com/i/history'])
    assert.throws(() => buildItem({pageUrl: u}, now), /post's time/, u);
  for (const u of ['https://x.com/luhsnaa/status/1', 'https://x.com/luhsnaa/article/1', 'https://netflix.com/home'])
    assert.equal(buildItem({pageUrl: u, tabTitle: 't'}, now).url, u);
});
