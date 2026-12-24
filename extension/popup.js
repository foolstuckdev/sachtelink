import {view} from './lib/state.js';
import {listSaves} from './lib/drive.js';
import {describe} from './lib/library.js';
import {drive, cached} from './lib/auth.js';

const el = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

// The five newest saves in Drive. Never opens a sign-in window by itself.
let newest;
async function loadNewest() {
  try {
    const deps = drive(false);
    const files = (await listSaves(deps)).slice(0, 5);
    newest = await cached((titles) => describe(files, titles, deps));
  } catch {
    newest = undefined; // Not signed in or offline: show what this computer remembers.
  }
}

async function render() {
  const {state = {}} = await chrome.storage.local.get('state');
  const recent = newest ?? state.recent ?? [];
  const {status, busy, button} = view({...state, recent}, tab.url, Date.now());
  el('status').textContent = status;
  el('save').textContent = button;
  el('save').disabled = busy;
  el('heading').hidden = recent.length === 0;
  el('recent').replaceChildren(...recent.map(({id, title, url}) => {
    const href = id ? `library.html#${id}` : url;
    const link = Object.assign(document.createElement('a'), {textContent: title, href, target: '_blank', title: url});
    const item = document.createElement('li');
    item.append(link);
    return item;
  }));
  el('folder').hidden = !state.folderId;
  el('folder').href = `https://drive.google.com/drive/folders/${encodeURIComponent(state.folderId ?? '')}`;
  el('account').textContent = state.email ? `Saving to ${state.email}` : '';
}

el('save').addEventListener('click', () => {
  el('save').disabled = true;
  chrome.runtime.sendMessage({type: 'save', tab: {url: tab.url, title: tab.title}});
});
chrome.storage.onChanged.addListener(async (changes) => {
  if (changes.state?.newValue?.status?.kind === 'saved') await loadNewest();
  if (changes.state) await render();
});
await render();
await loadNewest();
await render();
