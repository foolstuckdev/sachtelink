// One set of operations, wherever the saves are: {local} for this device, else Drive.
import * as drive from './drive.js';

export const listSaves = (deps) => (deps.local ? deps.local.list() : drive.listSaves(deps));
export const readSave = (id, deps) => (deps.local ? deps.local.read(id) : drive.readSave(id, deps));
export const writeSave = (file, deps) => (deps.local ? deps.local.save(file) : drive.saveToDrive(file, deps));
export const updateSave = (id, content, deps) => (deps.local ? deps.local.update(id, content) : drive.updateSave(id, content, deps));
export const isTrashed = (id, deps) => (deps.local ? deps.local.isTrashed(id) : drive.isTrashed(id, deps));
// Change a save from what it holds now.
export const editSave = async (id, next, deps) => {
  if (deps.local) return deps.local.edit(id, next);
  const old = await drive.readSave(id, deps);
  const content = next(old);
  if (content !== old) await drive.updateSave(id, content, deps);
};
export const trashSave = (id, deps) => (deps.local ? deps.local.trash(id) : drive.trashSave(id, deps));
export const restoreSave = (id, deps) => (deps.local ? deps.local.restore(id) : drive.restoreSave(id, deps));
