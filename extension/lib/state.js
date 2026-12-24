// What the panel shows. Kept in chrome.storage so it survives closing the panel.
const STALE = 2 * 60_000;

const FADE = 8000;

// `from` is the tab a save started on, so its message is not shown over another page.
const status = (kind, text, at, from) => ({kind, text, at, ...(from && {from})});
export const saving = (state, text, at, from = state.status?.from) => ({...state, status: status('saving', text, at, from)});
export const failed = (state, text, at, from = state.status?.from) => ({...state, status: status('failed', text, at, from)});

export function saved(state, {title, url}, {folderId, email, existing, updated} = {}, at, from = state.status?.from) {
  const word = !existing ? 'Saved' : updated ? 'Updated' : 'Already saved';
  const others = (state.recent ?? []).filter((r) => r.url !== url);
  return {
    ...state,
    folderId: folderId ?? state.folderId,
    email: email ?? state.email,
    recent: [{title, url}, ...others].slice(0, 5),
    status: status('saved', `${word}: ${title}`, at, from),
  };
}

export function view({status, recent = []}, tabUrl, now) {
  const button = recent.some((r) => r.url === tabUrl) ? 'Already saved ✓' : 'Save this page';
  const quiet = {status: '', busy: false, button};
  if (!status || (status.from && status.from !== tabUrl)) return quiet;
  const {kind, text, at} = status;
  if (kind === 'failed') return {...quiet, status: `Not saved: ${text}`};
  if (kind === 'saved') return now - at > FADE ? quiet : {...quiet, status: `✓ ${text}`};
  if (now - at > STALE) return {...quiet, status: 'The last save did not finish. Try again.'};
  return {status: `${text}…`, busy: true, button};
}
