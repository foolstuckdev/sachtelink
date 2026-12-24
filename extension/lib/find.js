// Finding the saves a question is about. The model is too small to read them all.
import {chunk} from './summary.js';

const COMMON = new Set(('a an and are as at be been but by can did do does for from had has have how i if in into is it its me my not of on or our '
  + 'say says said save saved saves article articles about across all any that the their them there these they this to was we were what when '
  + 'where which who why will with you your tell show find anything something').split(' '));

const all = (text) => text.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? [];
export const keywords = (text) => [...new Set(all(text))].filter((word) => !COMMON.has(word));

export function find(question, docs, {limit = 6000, most = 4} = {}) {
  const asked = keywords(question);
  const parts = docs.flatMap((doc) => (chunk(doc.text, 900).length ? chunk(doc.text, 900) : ['']).map((part) => {
    const title = new Set(all(`${doc.title} ${doc.url}`));
    return {doc, part, title, words: new Set([...all(part), ...title])};
  }));
  // A word that is in few saves says more than one that is in all of them.
  const weight = new Map(asked.map((word) => {
    const holding = new Set(parts.filter((p) => p.words.has(word)).map((p) => p.doc.id)).size;
    return [word, holding ? Math.log(1 + docs.length / holding) : 0];
  }));
  const ranked = parts.map((p) => ({...p, score: asked.reduce((sum, word) => sum + (p.words.has(word) ? weight.get(word) * (p.title.has(word) ? 1.5 : 1) : 0), 0)}))
    .filter((p) => p.score > 0).sort((a, b) => b.score - a.score);

  const chosen = new Map(); // doc id → its passages, best save first.
  let used = 0;
  const take = (p, newSave) => {
    const has = chosen.get(p.doc.id);
    if (newSave ? has || chosen.size >= most : !has || has.parts.includes(p.part)) return;
    const size = p.part.length + (has ? 2 : p.doc.title.length + 8);
    if (used + size > limit) return;
    used += size;
    if (has) has.parts.push(p.part);
    else chosen.set(p.doc.id, {doc: p.doc, parts: [p.part]});
  };
  ranked.forEach((p) => take(p, true)); // One passage from each save first,
  ranked.forEach((p) => take(p, false)); // then more of the same if there is room.
  const found = [...chosen.values()];
  return {
    sources: found.map(({doc}) => ({id: doc.id, title: doc.title, url: doc.url})),
    excerpts: found.map(({doc, parts: kept}, i) => `[${i + 1}] ${doc.title}\n${kept.join('\n\n')}`.trim()).join('\n\n'),
  };
}

// Words your titles come back to, written as you would see them.
export function topics(titles, most = 3) {
  const seen = new Map();
  titles.forEach((title, at) => {
    const inTitle = new Map((title.match(/\p{L}{3,}/gu) ?? []).map((word) => [word.toLowerCase(), word]));
    for (const [key, word] of inTitle) {
      if (COMMON.has(key)) continue;
      const entry = seen.get(key) ?? {word, count: 0, titles: []};
      entry.titles.push(at);
      entry.count++;
      seen.set(key, entry);
    }
  });
  const capital = ({word}) => (word === word.toUpperCase() ? 1 : 0);
  const covered = new Set();
  return [...seen.values()].sort((a, b) => b.count - a.count || capital(b) - capital(a))
    // Two words from the same titles would ask the same thing twice.
    .filter((entry) => entry.titles.some((at) => !covered.has(at)) && entry.titles.forEach((at) => covered.add(at)) === undefined)
    .slice(0, most).map((e) => e.word);
}
