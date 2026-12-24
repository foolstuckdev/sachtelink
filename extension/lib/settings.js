// The Settings view of the side panel.
import {connect, disconnect} from './firecrawl.js';
import {accountEmail} from './drive.js';
import {drive} from './auth.js';

const el = (id) => document.getElementById(id);
const firecrawl = {storage: chrome.storage.local, fetch: (...args) => fetch(...args)};

async function renderDrive() {
  const {home, state} = await chrome.storage.local.get(['home', 'state']);
  const synced = home === 'drive';
  let connected = synced;
  if (synced) try { await drive(false).getToken(); } catch { connected = false; }
  const email = connected ? await accountEmail(drive(false)) : undefined;
  el('driveState').textContent = !synced ? 'On this device only.'
    : connected ? `Google Drive ✓ ${email ?? ''}` : 'Google Drive, signed out.';
  el('drive').hidden = connected;
  el('stop').hidden = !synced;
  el('folder').hidden = !synced || !state?.folderId;
}

async function renderText() {
  const {firecrawlAuth, firecrawlKey} = await chrome.storage.local.get(['firecrawlAuth', 'firecrawlKey']);
  const on = Boolean(firecrawlAuth || firecrawlKey);
  el('textState').textContent = on ? 'On ✓' : 'Off. X posts are saved as links.';
  el('on').hidden = on;
  el('advanced').hidden = on;
  el('off').hidden = !on;
}

// Errors show in the card they belong to.
async function attempt(state, work, render) {
  try { await work(); await render(); } catch (error) { el(state).textContent = error.message; }
}

export async function renderSettings() {
  await attempt('textState', () => {}, renderText);
  await attempt('driveState', () => {}, renderDrive);
}

export function wireSettings({connectDrive, stopSyncing}) {
  el('stop').addEventListener('click', () => attempt('driveState', stopSyncing, renderDrive));
  el('drive').addEventListener('click', () => attempt('driveState', connectDrive, renderDrive));
  el('on').addEventListener('click', () => attempt('textState', () => {
    el('textState').textContent = 'Waiting for your approval in the sign-in window…';
    return connect({
      ...firecrawl,
      redirectUri: chrome.identity.getRedirectURL(),
      launch: (url) => chrome.identity.launchWebAuthFlow({url, interactive: true}),
    });
  }, renderText));
  el('keep').addEventListener('click', () => attempt('textState', async () => {
    const key = el('key').value.trim();
    if (!key) return;
    await chrome.storage.local.set({firecrawlKey: key});
    el('key').value = ''; // Never shown again.
  }, renderText));
  el('off').addEventListener('click', () => attempt('textState', () => disconnect(firecrawl), renderText));
}
