// The extra step after choosing where saves go: text from sites we do not read ourselves (X today).
export async function offerPosts({wanted, connected, connect}) {
  if (!wanted || connected) return 'skipped';
  try {
    await connect();
    return 'on';
  } catch {
    return 'off'; // Offered again from Settings, and on any post saved without text.
  }
}
