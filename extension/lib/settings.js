// The Settings view of the side panel.
import {connect, disconnect} from './firecrawl.js';
import {accountEmail} from './drive.js';
import {friendly} from './ui.js';
import {deviceStore} from './local.js';
import {drive} from './auth.js';

const el = (id) => document.getElementById(id);
const firecrawl = {storage: chrome.storage.local, fetch: (...args) => fetch(...args)};

async function syncState(sync) {
  if (sync?.error) return friendly(new Error(sync.error)).text;
  const waiting = await deviceStore().pending();
  return waiting ? `${waiting} waiting to sync.` : 'Synced to Google Drive.';
}

async function renderDrive() {
  const {home, state, sync} = await chrome.storage.local.get(['home', 'state', 'sync']);
  const synced = home === 'drive';
  let connected = synced;
  if (synced) try { await drive(false).getToken(); } catch { connected = false; }
  const email = connected ? await accountEmail(drive(false)) : undefined;
  el('who').textContent = !synced ? 'Not signed in' : connected ? email ?? 'Google Drive' : 'Signed out of Google';
  el('where').textContent = !synced ? 'Saves stay on this device.'
    : !connected ? 'Sign in to resume sync.' : await syncState(sync);
  el('drive').hidden = connected;
  el('out').hidden = !synced;
  el('folder').hidden = !synced || !state?.folderId;
  el('folder').href = `https://drive.google.com/drive/folders/${encodeURIComponent(state?.folderId ?? '')}`;
}

export async function postsOn() {
  const {firecrawlAuth, firecrawlKey} = await chrome.storage.local.get(['firecrawlAuth', 'firecrawlKey']);
  return Boolean(firecrawlAuth || firecrawlKey);
}

// Opens Firecrawl's own window, where you sign up or sign in and approve.
export const connectPosts = () => connect({
  ...firecrawl,
  redirectUri: chrome.identity.getRedirectURL(),
  launch: (url) => chrome.identity.launchWebAuthFlow({url, interactive: true}),
});

async function renderText() {
  const on = await postsOn();
  el('textState').textContent = '';
  el('posts').checked = on;
  el('advanced').hidden = on;
}

// Errors show in the card they belong to.
async function attempt(state, work, render) {
  try { await work(); await render(); } catch (error) { el(state).textContent = friendly(error).text; }
}

let count = () => 0;

export async function renderSettings() {
  el('export').disabled = !count();
  el('exportCount').textContent = String(count());
  await attempt('textState', () => {}, renderText);
  await attempt('driveState', () => {}, renderDrive);
}

export function wireSettings({signIn, signOut, count: saved}) {
  count = saved;
  el('out').addEventListener('click', () => attempt('where', signOut, renderDrive));
  el('drive').addEventListener('click', () => attempt('where', signIn, renderDrive));
  el('posts').addEventListener('change', async () => {
    const on = el('posts').checked;
    el('posts').disabled = true;
    await attempt('textState', () => {
      if (!on) return disconnect(firecrawl);
      el('textState').textContent = 'Approve in the new window…';
      return connectPosts();
    }, renderText);
    el('posts').disabled = false;
    el('posts').checked = await postsOn(); // Shows what is true, even if it failed.
  });
  el('keep').addEventListener('click', () => attempt('textState', async () => {
    const key = el('key').value.trim();
    if (!key) return;
    await chrome.storage.local.set({firecrawlKey: key});
    el('key').value = ''; // Never shown again.
  }, renderText));
}
