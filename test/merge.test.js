import test from 'node:test'; import assert from 'node:assert/strict';
import {merge, mergeNotes} from '../extension/lib/merge.js';
import {parseNote, setNotes, setPage} from '../extension/lib/note.js';

const doc = (notes, page = '') => setPage(setNotes('---\nurl: "https://a.dev/"\n---\n', notes), page);

test('a change on one side only is taken, including a deletion', () => {
  assert.equal(mergeNotes('keep. drop.', 'keep. drop.', 'keep.'), 'keep.');
  assert.equal(mergeNotes('buy milk', 'buy oat milk', 'buy milk'), 'buy oat milk');
  assert.equal(mergeNotes('x', '', 'x'), '');
});
test('changes on both sides are both kept', () => {
  assert.equal(mergeNotes('base', 'mine', 'theirs'), 'theirs\n\nmine');
  assert.equal(mergeNotes(undefined, 'a', 'banana'), 'banana\n\na');
  assert.equal(mergeNotes('v', 'v12', 'v1'), 'v12');
  assert.equal(mergeNotes(undefined, 'two', 'one\n\ntwo'), 'one\n\ntwo');
});
test('the fuller page text is not replaced by an old stub', () => {
  assert.equal(parseNote(merge(doc('', 'stub'), doc('n', 'stub'), doc('', 'the whole article'))).page, 'the whole article');
  assert.equal(parseNote(merge(undefined, doc('n', 'stub'), doc('', 'the whole article'))).page, 'the whole article');
});
