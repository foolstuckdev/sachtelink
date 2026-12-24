// Saves one Markdown file into the "Satchelink" folder in Google Drive.
const FILES = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart';
const FOLDER = 'application/vnd.google-apps.folder';

export async function saveToDrive({name, content}, {getToken, dropToken, fetch}) {
  let token = await getToken();

  async function call(url, init = {}) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, {...init, signal: AbortSignal.timeout(30_000), headers: {...init.headers, Authorization: `Bearer ${token}`}});
      if (res.ok) return res.json();
      if (res.status === 401 && attempt === 1) {
        await dropToken(token);
        token = await getToken();
        continue;
      }
      const body = await res.json().catch(() => null);
      throw new Error(`Google Drive: ${res.status} ${body?.error?.message ?? res.statusText}`);
    }
  }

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
  const uploaded = await call(`${UPLOAD}&fields=id`, {
    method: 'POST',
    headers: {'Content-Type': `multipart/related; boundary=${boundary}`},
    body: part('application/json', JSON.stringify({name, parents: [folder.id], mimeType: 'text/markdown'}))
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
