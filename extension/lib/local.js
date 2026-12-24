// Saves kept on this device, with the same operations Drive offers.
const KEEP_TRASH = 30 * 24 * 60 * 60_000;

export function localStore(table, now = () => new Date()) {
  const stamp = () => now().toISOString();
  const row = async (id) => {
    const found = await table.get(id);
    if (!found) throw new Error('That save is no longer on this device.');
    return found;
  };
  // Your changes are marked, so sync knows to send them.
  const change = async (id, fields) => table.put({...await row(id), ...fields, modifiedTime: stamp(), dirty: true});
  const add = async (fields) => {
    const id = `local-${crypto.randomUUID()}`;
    await table.put({modifiedTime: stamp(), createdTime: stamp(), ...fields, id});
    return {id};
  };
  return {
    async list() {
      const rows = [];
      for (const each of await table.all()) {
        if (!each.trashed) rows.push(each);
        else if (now() - new Date(each.modifiedTime) > KEEP_TRASH && !(each.dirty && each.driveId)) await table.delete(each.id);
      }
      return rows.sort((a, b) => b.createdTime.localeCompare(a.createdTime))
        .map(({id, name, createdTime, modifiedTime}) => ({id, name, createdTime, modifiedTime}));
    },
    read: async (id) => (await row(id)).content,
    save: ({name, content}) => add({name, content, dirty: true}),
    update: (id, content) => change(id, {content}),
    trash: (id) => change(id, {trashed: true}),
    restore: (id) => change(id, {trashed: false}),

    // For sync.
    rows: () => table.all(),
    row,
    add: ({createdTime, ...fields}) => add({...fields, ...(createdTime && {createdTime}), dirty: false}),
    link: async (id, fields) => table.put({...await row(id), ...fields}),
    // Records what Drive now has. If you changed it meanwhile, it stays marked and goes again.
    async settle(seen, fields) {
      const current = await row(seen.id);
      if (current.modifiedTime === seen.modifiedTime) {
        const moved = 'content' in fields && fields.content !== current.content;
        await table.put({...current, ...fields, dirty: false, ...(moved && {modifiedTime: stamp()})});
      } else {
        const {content, ...rest} = fields;
        await table.put({...current, ...rest});
      }
    },
    // Deleted elsewhere: kept in the trash here for a while, with nothing to send.
    gone: async (id) => table.put({...await row(id), trashed: true, dirty: false, modifiedTime: stamp()}),
    async forgetRemote() {
      for (const each of await table.all()) {
        const {driveId, driveTime, ...rest} = each;
        await table.put({...rest, dirty: true});
      }
    },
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
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = tx.onabort = () => reject(tx.error);
    });
  };
  return {
    all: () => run('readonly', (s) => s.getAll()),
    get: (id) => run('readonly', (s) => s.get(id)),
    put: (row) => run('readwrite', (s) => s.put(row)),
    delete: (id) => run('readwrite', (s) => s.delete(id)),
  };
}
