import {parseNote} from './note.js';
import {readSave} from './drive.js';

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
    list.push({...file, title: cache[file.id]?.title || file.name, url: cache[file.id]?.url ?? ''});
  }
  return list;
}

export async function exportAll(files, deps) {
  const notes = [];
  for (const file of files) notes.push((await readSave(file.id, deps)).trimEnd());
  return `${notes.join('\n\n')}\n`;
}
