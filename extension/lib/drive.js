// Saves one Markdown file into the "Satchelink" folder in Google Drive.
const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
// Drive's own change time, kept so sync can tell what changed elsewhere.
const FOLDER = 'application/vnd.google-apps.folder';

// Sends a request with the Google token, renewing it once if it has expired.
function api({getToken, dropToken, fetch}) {
  let token;
  return async function request(url, init = {}) {
    token ??= await getToken();
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, {...init, signal: AbortSignal.timeout(30_000), headers: {...init.headers, Authorization: `Bearer ${token}`}});
      if (res.ok) return res;
      if (res.status === 401 && attempt === 1) {
        await dropToken(token);
        token = await getToken();
        continue;
      }
      const body = await res.json().catch(() => null);
      throw new Error(`Google Drive: ${res.status} ${body?.error?.message ?? res.statusText}`);
    }
  };
}

export async function saveToDrive({name, content, createdTime}, deps) {
  const request = api(deps);
  const call = async (url, init) => (await request(url, init)).json();

  const query = new URLSearchParams({
    q: `name='Satchelink' and mimeType='${FOLDER}' and trashed=false`,
    fields: 'files(id)',
  });
  const found = await call(`${FILES}?${query}`);
  const folder = found.files[0] ?? await call(`${FILES}?fields=id`, {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({name: 'Satchelink', mimeType: FOLDER}),
  });

  const boundary = `satchelink-${crypto.randomUUID()}`;
  const part = (type, body) => `--${boundary}\r\nContent-Type: ${type}; charset=UTF-8\r\n\r\n${body}\r\n`;
  const uploaded = await call(`${UPLOAD}&fields=id,modifiedTime`, {
    method: 'POST',
    headers: {'Content-Type': `multipart/related; boundary=${boundary}`},
    body: part('application/json', JSON.stringify({name, parents: [folder.id], mimeType: 'text/markdown', ...(createdTime && {createdTime})}))
      + part('text/markdown', content) + `--${boundary}--`,
  });
  return {...uploaded, folderId: folder.id};
}

// Shown in the panel. Missing it never stops a save.
export async function accountEmail({getToken, fetch}) {
  try {
    const res = await fetch('https://www.googleapis.com/drive/v3/about?fields=user(emailAddress)', {
      signal: AbortSignal.timeout(10_000),
      headers: {Authorization: `Bearer ${await getToken()}`},
    });
    return res.ok ? (await res.json()).user?.emailAddress : undefined;
  } catch {
    return undefined;
  }
}

// drive.file only ever shows this extension the files it created.
export async function listSaves(deps) {
  const request = api(deps);
  const files = [];
  let pageToken;
  do {
    const query = new URLSearchParams({
      q: "mimeType='text/markdown' and trashed=false",
      orderBy: 'createdTime desc',
      fields: 'nextPageToken,files(id,name,createdTime,modifiedTime)',
      pageSize: '100',
      ...(pageToken && {pageToken}),
    });
    const page = await (await request(`${FILES}?${query}`)).json();
    files.push(...page.files);
    pageToken = page.nextPageToken;
  } while (pageToken);
  return files;
}

export async function readSave(id, deps) {
  return (await api(deps)(`${FILES}/${encodeURIComponent(id)}?alt=media`)).text();
}

async function setTrashed(id, trashed, deps) {
  await api(deps)(`${FILES}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({trashed}),
  });
}
export const trashSave = (id, deps) => setTrashed(id, true, deps);
export const restoreSave = (id, deps) => setTrashed(id, false, deps);

// Only a clear yes counts: a file we cannot see is not the same as a deleted one.
export async function isTrashed(id, deps) {
  try {
    return (await (await api(deps)(`${FILES}/${encodeURIComponent(id)}?fields=trashed`)).json()).trashed === true;
  } catch (error) {
    if (/Google Drive: 404/.test(error.message)) return false;
    throw error;
  }
}

export async function updateSave(id, content, deps) {
  const res = await api(deps)(`https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(id)}?uploadType=media&fields=modifiedTime`, {
    method: 'PATCH',
    headers: {'Content-Type': 'text/markdown; charset=UTF-8'},
    body: content,
  });
  return res.json().catch(() => ({}));
}
