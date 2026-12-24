// Google sign-in for the panel and the list page. Quiet unless asked to prompt.
export const drive = (interactive) => ({
  getToken: async () => (await chrome.identity.getAuthToken({interactive})).token,
  dropToken: (token) => chrome.identity.removeCachedAuthToken({token}),
  fetch: (...args) => fetch(...args),
});

export async function cached(work) {
  const {titles = {}} = await chrome.storage.local.get('titles');
  const result = await work(titles);
  await chrome.storage.local.set({titles});
  return result;
}
