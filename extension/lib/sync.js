// Keeps this device and Drive the same. The panel only ever reads this device.
import {listSaves, readSave, writeSave, updateSave, trashSave, restoreSave, isTrashed} from './store.js';
import {parseNote, sameLink} from './note.js';
import {merge} from './merge.js';

export async function sync(local, remote) {
  let changed = false;
  let folderId;
  let failure;
  // One save that fails waits for next time; the others still go.
  const attempt = async (work) => {
    try { await work(); } catch (error) { failure ??= error; }
  };
  const there = new Map((await listSaves(remote)).map((file) => [file.id, file]));
  const before = await local.rows();
  const known = new Set(before.map((row) => row.driveId));
  const unlinked = before.filter((row) => !row.driveId && !row.trashed);

  // In Drive but not here yet: saved on another device, or uploaded just before a restart.
  for (const file of there.values()) {
    if (known.has(file.id)) continue;
    await attempt(async () => {
      const content = await readSave(file.id, remote);
      const url = parseNote(content).url;
      const at = unlinked.findIndex((row) => url && sameLink(parseNote(row.content).url, url));
      const found = {driveId: file.id, driveTime: file.modifiedTime, content};
      if (at >= 0) await local.join(unlinked.splice(at, 1)[0].id, found);
      else await local.add({...found, name: file.name, createdTime: file.createdTime});
      changed = true;
    });
  }

  for (const seen of await local.rows()) {
    await attempt(async () => {
      const row = await local.row(seen.id);
      const file = there.get(row.driveId);
      const create = async () => {
        const made = await writeSave({name: row.name, content: row.content, createdTime: row.createdTime}, remote);
        folderId = made.folderId ?? folderId;
        await local.settle(row, {content: row.content, driveId: made.id, driveTime: made.modifiedTime});
      };
      const push = async (content) => {
        const sent = await updateSave(row.driveId, content, remote);
        await local.settle(row, {content, driveTime: sent?.modifiedTime});
      };
      const pull = async (fields) => {
        await local.settle(row, {...fields, content: await readSave(row.driveId, remote), driveTime: file.modifiedTime});
        changed = true;
      };

      if (row.held) {
        // Waiting for your answer, unless it has been deleted there too.
        if (!file && await isTrashed(row.driveId, remote)) await local.gone(row.id);
      } else if (row.trashed) {
        if (row.dirty) {
          if (file) await trashSave(row.driveId, remote);
          await local.settle(row, {});
        } else if (file && !await isTrashed(row.driveId, remote)) {
          await pull({trashed: false}); // Taken back out of the trash in Drive.
        }
      } else if (!row.driveId) {
        await create();
      } else if (!file) {
        if (row.dirty) {
          // Undone here, or edited after it was deleted elsewhere.
          try {
            await restoreSave(row.driveId, remote);
            await push(row.content);
          } catch (error) {
            if (!/Google Drive: 404/.test(error.message)) throw error;
            await create(); // Gone for good.
          }
        } else if (await isTrashed(row.driveId, remote)) {
          await local.gone(row.id);
          changed = true;
        }
      } else if (file.modifiedTime !== row.driveTime) {
        if (!row.dirty) return pull();
        await push(merge(row.base, row.content, await readSave(row.driveId, remote)));
        changed = true;
      } else if (row.dirty) {
        await push(row.content);
      }
    });
  }
  if (failure) throw Object.assign(failure, {changed});
  return {changed, folderId};
}
