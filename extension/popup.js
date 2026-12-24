import {view} from './lib/state.js';

const el = (id) => document.getElementById(id);
const [tab] = await chrome.tabs.query({active: true, currentWindow: true});

async function render() {
  const {state = {}} = await chrome.storage.local.get('state');
  const {status, busy, button} = view(state, tab.url, Date.now());
  el('status').textContent = status;
  el('save').textContent = button;
  el('save').disabled = busy;
  const recent = state.recent ?? [];
  el('heading').hidden = recent.length === 0;
  el('recent').replaceChildren(...recent.map(({title, url}) => {
    const link = Object.assign(document.createElement('a'), {textContent: title, href: url, target: '_blank', title: url});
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
chrome.storage.onChanged.addListener(render);
await render();
