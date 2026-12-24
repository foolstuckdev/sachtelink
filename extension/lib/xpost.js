// The text of one X post, fetched by its public link through Firecrawl.
// Your X login is not used and no X page is read.
const POST = /^\/[^/]+\/(status|article)\/\d+/;

export function isXPost(address) {
  if (!URL.canParse(address)) return false;
  const {hostname, pathname} = new URL(address);
  return /(^|\.)(x|twitter)\.com$/.test(hostname) && POST.test(pathname);
}

const PREFIX = {'header-one': '# ', 'header-two': '## ', 'header-three': '### ', 'unordered-list-item': '- ', 'ordered-list-item': '1. ', blockquote: '> '};

export function postText(post) {
  const state = post.article?.article_results?.result?.content_state;
  if (!state) {
    const text = post.note_tweet?.note_tweet_results?.result?.text ?? post.legacy?.full_text ?? '';
    return /^https:\/\/t\.co\/\S+$/.test(text) ? '' : text; // A bare short link says nothing.
  }
  const entities = new Map(Object.values(state.entityMap ?? {}).map((e) => [String(e.key), e.value]));
  return state.blocks
    .filter((block) => block.type !== 'atomic' && block.text.trim())
    .map((block) => {
      const links = (block.entityRanges ?? []).map((r) => entities.get(String(r.key))?.data?.url).filter(Boolean);
      const after = links.length ? ` (${links.join(', ')})` : '';
      return `${PREFIX[block.type] ?? ''}${block.text.trim()}${after}`;
    })
    .join('\n\n');
}

export async function fetchPost(address, key, fetch) {
  const {origin, pathname} = new URL(address); // Tracking parameters stay here.
  const res = await fetch('https://api.firecrawl.dev/v2/scrape', {
    method: 'POST',
    signal: AbortSignal.timeout(60_000),
    headers: {'Content-Type': 'application/json', Authorization: `Bearer ${key}`},
    body: JSON.stringify({alexandria: {provider: 'scrapecreators', capability: 'x/post', options: {url: origin + pathname, cache_max_age: '30d'}}}),
  });
  const body = await res.json().catch(() => null);
  const result = body?.data?.alexandria?.[0];
  if (!res.ok || !result?.data) {
    const reason = result?.error?.message ?? body?.error ?? res.statusText;
    throw new Error(`Firecrawl: ${res.ok ? '' : `${res.status} `}${reason || 'no post came back'}`);
  }
  return postText(result.data);
}

// Held on this computer only until it is in Drive, so a failed write does not cost a second credit.
export async function keptText(url, storage, fetchIt) {
  const key = `posttext:${url}`;
  const held = (await storage.get(key))[key];
  if (held) return held;
  const text = await fetchIt();
  if (text) await storage.set({[key]: text});
  return text;
}
export const forgetText = (url, storage) => storage.remove(`posttext:${url}`);
