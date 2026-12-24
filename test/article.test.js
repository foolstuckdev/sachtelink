import test from 'node:test'; import assert from 'node:assert/strict';
import {postText} from '../extension/lib/xpost.js';
import {blocks, inline} from '../extension/lib/ui.js';
const block = (type, text, extra = {}) => ({type, text, entityRanges: [], inlineStyleRanges: [], ...extra});
const at = (key, offset, length) => ({entityRanges: [{key, offset, length}]});
const post = {article: {article_results: {result: {
  cover_media: {media_info: {original_img_url: 'https://pbs.twimg.com/media/cover.jpg'}},
  media_entities: [{media_id: '7', media_info: {original_img_url: 'https://pbs.twimg.com/media/chart.jpg'}}],
  content_state: {
    entityMap: [
      {key: '0', value: {type: 'MEDIA', data: {mediaItems: [{mediaId: '7'}]}}},
      {key: '1', value: {type: 'DIVIDER', data: {}}},
      {key: '2', value: {type: 'LINK', data: {url: 'https://a.dev/w'}}},
      {key: '3', value: {type: 'MARKDOWN', data: {markdown: '```\nrun me\n```'}}},
    ],
    blocks: [
      block('unstyled', 'why care: now', {inlineStyleRanges: [{offset: 0, length: 10, style: 'Bold'}]}),
      block('atomic', ' ', at(0, 0, 1)),
      block('atomic', ' ', at(1, 0, 1)),
      block('header-one', 'first', {inlineStyleRanges: [{offset: 0, length: 5, style: 'Bold'}]}),
      block('header-two', 'second'),
      block('blockquote', 'is a human talking?'),
      block('ordered-list-item', 'a'), block('ordered-list-item', 'b'),
      block('unordered-list-item', 'weights here', at(2, 0, 7)),
      block('atomic', ' ', at(3, 0, 1)),
    ],
  },
}}}};
test('an article keeps its images, dividers, bold, links, numbering and code', () => {
  assert.equal(postText(post), [
    '![](https://pbs.twimg.com/media/cover.jpg)',
    '**why care:** now',
    '![](https://pbs.twimg.com/media/chart.jpg)',
    '---', '# first', '## second', '> is a human talking?', '1. a', '2. b',
    '- [weights](https://a.dev/w) here',
    '```\nrun me\n```',
  ].join('\n\n'));
});
test('the panel reads each kind back', () => {
  assert.deepEqual(blocks(postText(post)).map((b) => b.type), ['img', 'p', 'img', 'hr', 'h', 'h', 'quote', 'li', 'li', 'li', 'code']);
  const out = blocks(postText(post));
  assert.equal(out[0].src, 'https://pbs.twimg.com/media/cover.jpg');
  assert.deepEqual([out[4].level, out[5].level, out[6].text], [1, 2, 'is a human talking?']);
  assert.deepEqual([out[7].ordered, out[9].ordered, out[10].text], [true, false, 'run me']);
});
test('only web images are shown', () => {
  assert.equal(blocks('![](javascript:alert(1))')[0].type, 'p');
  assert.equal(blocks('![](http://a.dev/x.png)')[0].type, 'p');
});
test('bold and links inside a line', () => {
  assert.deepEqual(inline('a **b** [c](https://d.dev/) e [f](javascript:x)'), [
    {text: 'a '}, {text: 'b', bold: true}, {text: ' '}, {text: 'c', href: 'https://d.dev/'}, {text: ' e [f](javascript:x)'},
  ]);
});
