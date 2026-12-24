import {parseNote, cleanTitle, sameLink, addText, setPage} from './note.js';
import {listSaves, readSave, saveToDrive, updateSave, trashSave} from './drive.js';

// Adds title, link and what was kept to each file, reading a note again only when it changed.
export async function describe(files, cache, deps) {
  const list = [];
  for (const file of files) {
    if (!cache[file.id]?.has || cache[file.id].at !== file.modifiedTime) {
      try {
        const {title, url, page, text, notes} = parseNote(await readSave(file.id, deps));
        cache[file.id] = {title, url, at: file.modifiedTime, has: {page: Boolean(page), highlights: Boolean(text), notes: Boolean(notes)}};
      } catch {
        // Listed by name now, and read again next time.
      }
    }
    list.push({...file, title: cleanTitle(cache[file.id]?.title ?? '') || file.name, url: cache[file.id]?.url ?? '', has: cache[file.id]?.has});
  }
  return list;
}

export async function exportAll(files, deps, onEach = () => {}) {
  const notes = [];
  for (const file of files) {
    notes.push((await readSave(file.id, deps)).trimEnd());
    onEach(notes.length);
  }
  return `${notes.join('\n\n')}\n`;
}

// One note per link: saving it again writes only if a highlight or the page text is new.
export async function saveNote(file, cache, deps) {
  const list = await describe(await listSaves(deps), cache, deps);
  const match = list.find((save) => sameLink(save.url, file.url));
  if (!match) return saveToDrive(file, deps);
  const old = await readSave(match.id, deps);
  const next = setPage(addText(old, file.text), file.page);
  if (next !== old) await updateSave(match.id, next, deps);
  return {id: match.id, existing: true, updated: next !== old};
}

// Everything after the first (newest) save of each link.
export function extraCopies(list) {
  return list.filter((save, i) => list.slice(0, i).some((first) => sameLink(first.url, save.url)));
}

// Trashes copies that hold nothing the kept note lacks. Returns how many went.
export async function removeCopies(list, deps) {
  const kept = new Map();
  let removed = 0;
  for (const copy of extraCopies(list)) {
    const first = list.find((save) => sameLink(save.url, copy.url));
    if (!kept.has(first.id)) kept.set(first.id, parseNote(await readSave(first.id, deps)));
    const {text, page, notes} = parseNote(await readSave(copy.id, deps));
    const keeper = kept.get(first.id);
    if (keeper.text.includes(text) && keeper.page.includes(page) && keeper.notes.includes(notes)) {
      await trashSave(copy.id, deps);
      removed++;
    }
  }
  return removed;
}

// For a post saved before its text could be fetched.
export async function addPostText({id, url}, deps) {
  const text = await deps.fetchPost(url);
  if (text === undefined) throw new Error('Firecrawl is not connected.');
  if (!text) throw new Error('Firecrawl returned no text for this post.');
  // Read after fetching, so notes typed meanwhile are kept.
  await updateSave(id, setPage(await readSave(id, deps), text), deps);
}
