// Where saves go: 'local', 'drive', or not chosen yet.
export async function homeOf(storage, silentToken) {
  const {home} = await storage.get('home');
  if (home) return home === 'out' ? undefined : home; // Signed out: ask again.
  // Someone already using Drive keeps using it.
  try {
    if (!await silentToken()) return undefined;
  } catch {
    return undefined;
  }
  await storage.set({home: 'drive'});
  return 'drive';
}

// Drops Google's permission too, so signing in again asks properly. Saves stay on this device.
export async function signOut(storage, identity, send) {
  try {
    const {token} = await identity.getAuthToken({interactive: false});
    await send(`https://accounts.google.com/o/oauth2/revoke?token=${encodeURIComponent(token)}`);
  } catch {
    // Already signed out, or offline: nothing more to revoke from here.
  }
  await identity.clearAllCachedAuthTokens();
  await storage.set({home: 'out', sync: {error: ''}});
}
