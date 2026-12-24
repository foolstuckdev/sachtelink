// What the panel shows. Kept in chrome.storage so it survives closing the panel.
const STALE = 2 * 60_000;

export const saving = (state, text, at) => ({...state, status: {kind: 'saving', text, at}});
export const failed = (state, text, at) => ({...state, status: {kind: 'failed', text, at}});

export function saved(state, {title, url}, {folderId, email, existing, updated} = {}, at) {
  const word = !existing ? 'Saved' : updated ? 'Updated' : 'Already saved';
  const others = (state.recent ?? []).filter((r) => r.url !== url);
  return {
    ...state,
    folderId: folderId ?? state.folderId,
    email: email ?? state.email,
    recent: [{title, url}, ...others].slice(0, 5),
    status: {kind: 'saved', text: `${word}: ${title}`, at},
  };
}

export function view({status, recent = []}, tabUrl, now) {
  const button = recent.some((r) => r.url === tabUrl) ? 'Already saved ✓' : 'Save this page';
  if (!status) return {status: '', busy: false, button};
  const {kind, text, at} = status;
  if (kind === 'failed') return {status: `Not saved: ${text}`, busy: false, button};
  if (kind === 'saved') return {status: `✓ ${text}`, busy: false, button};
  if (now - at > STALE) return {status: 'The last save did not finish. Try again.', busy: false, button};
  return {status: `${text}…`, busy: true, button};
}
