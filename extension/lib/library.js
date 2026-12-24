import {parseNote, cleanTitle, sameLink, addText} from './note.js';
import {listSaves, readSave, saveToDrive, updateSave, trashSave} from './drive.js';

// Adds title and link to each file, reading a note only the first time it is seen.
export async function describe(files, cache, deps) {
  const list = [];
  for (const file of files) {
    if (!cache[file.id]) {
      try {
        const {title, url} = parseNote(await readSave(file.id, deps));
        cache[file.id] = {title, url};
      } catch {
        // Listed by name now, and read again next time.
      }
    }
    list.push({...file, title: cleanTitle(cache[file.id]?.title ?? '') || file.name, url: cache[file.id]?.url ?? ''});
  }
  return list;
}

export async function exportAll(files, deps) {
  const notes = [];
  for (const file of files) notes.push((await readSave(file.id, deps)).trimEnd());
  return `${notes.join('\n\n')}\n`;
}

// One note per link: saving it again only adds newly highlighted text.
export async function saveNote(file, cache, deps) {
  const list = await describe(await listSaves(deps), cache, deps);
  const match = list.find((save) => sameLink(save.url, file.url));
  if (!match) return saveToDrive(file, deps);
  const old = await readSave(match.id, deps);
  const next = addText(old, file.text);
  if (next !== old) await updateSave(match.id, next, deps);
  return {id: match.id, existing: true};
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
    const {text, notes} = parseNote(await readSave(copy.id, deps));
    if (kept.get(first.id).text.includes(text) && kept.get(first.id).notes.includes(notes)) {
      await trashSave(copy.id, deps);
      removed++;
    }
  }
  return removed;
}
