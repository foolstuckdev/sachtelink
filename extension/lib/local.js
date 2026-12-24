// Saves kept on this device, with the same operations Drive offers.
import {merge} from './merge.js';

const KEEP_TRASH = 30 * 24 * 60 * 60_000;

// Which Google account is in use, and whether you stopped syncing.
const settings = async () => {
  const {syncAccount, home} = await chrome.storage.local.get(['syncAccount', 'home']);
  return {account: syncAccount, paused: home !== 'drive'};
};
export const deviceStore = (table = deviceTable()) => localStore(table, undefined, settings);

export function localStore(table, now = () => new Date(), context = async () => ({})) {
  const stamp = () => now().toISOString();
  const found = (row) => {
    if (!row) throw new Error('That save is no longer on this device.');
    return row;
  };
  const row = async (id) => found(await table.get(id));
  // The panel and the worker both write, so every change reads and writes in one step.
  const apply = (id, next) => table.update(id, (current) => next(found(current)));
  // Each account has its own saves. Ones made before any sign-in have no account yet.
  const mine = async () => {
    const {account} = await context();
    return (await table.all()).filter((r) => !r.account || r.account === account);
  };
  const held = async () => (await mine()).filter((r) => r.held);
  // Your changes are marked, so sync knows to send them.
  const change = (id, fields) => apply(id, (r) => ({...r, ...fields, modifiedTime: stamp(), dirty: true}));
  const add = async (fields) => {
    const id = `local-${crypto.randomUUID()}`;
    const {account} = await context();
    await table.put({modifiedTime: stamp(), createdTime: stamp(), ...(account && {account}), ...fields, id});
    return {id};
  };
  return {
    async list() {
      for (const each of await table.all()) {
        if (each.trashed && now() - new Date(each.modifiedTime) > KEEP_TRASH && !(each.dirty && each.driveId)) await table.delete(each.id);
      }
      const rows = (await mine()).filter((r) => !r.trashed);
      return rows.sort((a, b) => b.createdTime.localeCompare(a.createdTime))
        .map(({id, name, createdTime, modifiedTime, driveId}) => ({id, name, createdTime, modifiedTime, ...(driveId && {driveId})}));
    },
    read: async (id) => (await row(id)).content,
    save: ({name, content}) => add({name, content, dirty: true}),
    update: (id, content) => change(id, {content}),
    edit: (id, next) => apply(id, (r) => {
      const content = next(r.content);
      return content === r.content ? r : {...r, content, modifiedTime: stamp(), dirty: true};
    }),
    // A delete made while sync is off is held until you say what Drive should do.
    async trash(id) {
      const {paused} = await context();
      await apply(id, (r) => ({...r, trashed: true, dirty: true, modifiedTime: stamp(), ...(paused && r.driveId && {held: true})}));
    },
    restore: (id) => change(id, {trashed: false, held: false}),
    held: async () => (await held()).length,
    pending: async () => (await mine()).filter((r) => r.dirty && !r.held && (r.driveId || !r.trashed)).length,
    async release(alsoInDrive) {
      for (const each of await held()) {
        await apply(each.id, (r) => ({...r, held: false, modifiedTime: stamp(),
          ...(alsoInDrive ? {dirty: true} : {trashed: false, dirty: r.content !== r.base})}));
      }
    },
    // Saves with no account join the one you connect.
    async claim() {
      const {account} = await context();
      for (const each of await table.all()) {
        if (!each.account) await apply(each.id, (r) => ({...r, account}));
      }
    },

    // For sync.
    rows: mine,
    row,
    add: ({createdTime, content, ...fields}) => add({...fields, content, base: content, ...(createdTime && {createdTime}), dirty: false}),
    // This save and that Drive file are the same link: join them.
    join: (id, {driveId, driveTime, content}) => apply(id, (r) => {
      const joined = merge(undefined, r.content, content);
      return {...r, driveId, driveTime, base: content, content: joined, dirty: joined !== content, modifiedTime: stamp()};
    }),
    // Drive now holds `content`. Anything you changed since `seen` is merged with it and stays marked.
    settle: (seen, {content, ...fields}) => apply(seen.id, (r) => {
      const moved = r.modifiedTime !== seen.modifiedTime;
      if (content === undefined) return {...r, ...fields, dirty: moved};
      const next = moved ? merge(seen.content, r.content, content) : content;
      return {...r, ...fields, base: content, content: next, dirty: next !== content, ...(next !== r.content && {modifiedTime: stamp()})};
    }),
    // Deleted elsewhere: kept in the trash here for a while, with nothing to send.
    gone: (id) => apply(id, (r) => ({...r, trashed: true, held: false, dirty: false, modifiedTime: stamp()})),
  };
}

// The table, in IndexedDB. The panel and the background worker share it.
export function deviceTable() {
  let opening;
  const open = () => (opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('satchelink', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('saves', {keyPath: 'id'});
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  }));
  const run = async (mode, work) => {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction('saves', mode);
      const request = work(tx.objectStore('saves'));
      tx.oncomplete = () => resolve(request?.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  };
  return {
    all: () => run('readonly', (s) => s.getAll()),
    get: (id) => run('readonly', (s) => s.get(id)),
    put: (row) => run('readwrite', (s) => s.put(row)),
    delete: (id) => run('readwrite', (s) => s.delete(id)),
    // Read and write inside one transaction, so nothing slips in between.
    async update(id, next) {
      let failed;
      try {
        await run('readwrite', (s) => {
          const request = s.get(id);
          request.onsuccess = () => {
            try { s.put(next(request.result)); } catch (error) { failed = error; s.transaction.abort(); }
          };
        });
      } catch (error) {
        throw failed ?? error;
      }
    },
  };
}
