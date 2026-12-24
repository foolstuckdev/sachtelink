// Where saves go: 'local', 'drive', or not chosen yet.
export async function homeOf(storage, silentToken) {
  const {home} = await storage.get('home');
  if (home) return home;
  // Someone already using Drive keeps using it.
  try {
    if (!await silentToken()) return undefined;
  } catch {
    return undefined;
  }
  await storage.set({home: 'drive'});
  return 'drive';
}
