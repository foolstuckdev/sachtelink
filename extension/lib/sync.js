// Keeps this device and Drive the same. The panel only ever reads this device.
import {listSaves, readSave, writeSave, updateSave, trashSave, restoreSave, isTrashed} from './store.js';
import {parseNote, sameLink, addText, setPage, setNotes} from './note.js';

// Both sides changed: keep every highlight and both sets of notes.
export function merge(theirs, mine) {
  const extra = parseNote(mine);
  let out = theirs;
  for (const highlight of extra.highlights) out = addText(out, highlight);
  out = setPage(out, extra.page);
  const kept = parseNote(out).notes;
  if (!extra.notes || kept.includes(extra.notes)) return out;
  return setNotes(out, extra.notes.includes(kept) ? extra.notes : `${kept}\n\n${extra.notes}`);
}

export async function sync(local, remote) {
  let changed = false;
  let folderId;
  const there = new Map((await listSaves(remote)).map((file) => [file.id, file]));
  const rows = await local.rows();
  const known = new Set(rows.map((row) => row.driveId));

  // In Drive but not here yet: saved on another device, or uploaded just before a restart.
  const unknown = [];
  for (const file of there.values()) {
    if (known.has(file.id)) continue;
    const content = await readSave(file.id, remote);
    unknown.push({file, content, url: parseNote(content).url});
  }
  for (const row of rows) {
    if (row.driveId || row.trashed) continue;
    const url = parseNote(row.content).url;
    const at = unknown.findIndex((u) => url && sameLink(u.url, url));
    if (at < 0) continue;
    const [{file, content}] = unknown.splice(at, 1);
    await local.link(row.id, {driveId: file.id, driveTime: file.modifiedTime});
    await local.update(row.id, merge(content, row.content));
    Object.assign(row, await local.row(row.id), {joined: true}); // The joined note is sent below.
  }
  for (const {file, content} of unknown) {
    await local.add({name: file.name, content, createdTime: file.createdTime, driveId: file.id, driveTime: file.modifiedTime});
    changed = true;
  }

  for (const row of rows) {
    const file = there.get(row.driveId);
    const create = async () => {
      const made = await writeSave({name: row.name, content: row.content, createdTime: row.createdTime}, remote);
      folderId = made.folderId ?? folderId;
      await local.settle(row, {driveId: made.id, driveTime: made.modifiedTime});
    };
    const push = async (content) => {
      const sent = await updateSave(row.driveId, content, remote);
      await local.settle(row, {content, driveTime: sent?.modifiedTime});
    };

    if (row.trashed) {
      if (row.dirty) {
        if (file) await trashSave(row.driveId, remote);
        await local.settle(row, {});
      } else if (file) {
        // Taken back out of the trash in Drive.
        await local.settle(row, {trashed: false, content: await readSave(row.driveId, remote), driveTime: file.modifiedTime});
        changed = true;
      }
    } else if (!row.driveId) {
      await create();
    } else if (!file) {
      if (row.dirty) {
        // Undone here, or edited after it was deleted elsewhere.
        try {
          await restoreSave(row.driveId, remote);
          await push(row.content);
        } catch {
          await create();
        }
      } else if (await isTrashed(row.driveId, remote)) {
        await local.gone(row.id);
        changed = true;
      }
    } else if (row.joined) {
      await push(row.content);
    } else if (file.modifiedTime !== row.driveTime) {
      const theirs = await readSave(row.driveId, remote);
      if (row.dirty) await push(merge(theirs, row.content));
      else await local.settle(row, {content: theirs, driveTime: file.modifiedTime});
      changed = true;
    } else if (row.dirty) {
      await push(row.content);
    }
  }
  return {changed, folderId};
}
