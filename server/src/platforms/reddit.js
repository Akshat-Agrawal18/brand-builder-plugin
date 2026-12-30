// Reddit stopped taking new API apps on 31 October 2026, so nothing is ever sent from here:
// the person opens Reddit's own post screen, already filled in, and presses Post themselves.
// Nothing votes, comments or sends one post to many communities.

// Longer links than this get refused by web servers, so a long text is pasted instead of filled in.
const MAX_URL = 6000;

export const community = (name) => String(name || '').trim().replace(/^\/?r\//i, '').replace(/\/+$/, '');

export function submitUrl(post, media = []) {
  const { subreddit, title, link } = post.options;
  const type = link ? 'LINK' : media.some((m) => m?.kind === 'video') || media.length === 1 ? 'IMAGE' : media.length ? 'GALLERY' : 'TEXT';
  const base = `https://www.reddit.com/r/${encodeURIComponent(subreddit)}/submit`;
  const query = new URLSearchParams({ type, title, ...(link ? { url: link } : {}) }).toString().replaceAll('+', '%20');
  const url = `${base}?${query}`;
  if (!post.text) return url;
  const filled = `${url}&selftext=true&text=${encodeURIComponent(post.text)}`;
  return filled.length <= MAX_URL ? filled : url;
}

export default {
  id: 'reddit',
  label: 'Reddit',
  // No sign-in, no keys: posts wait on the web page until the person posts them.
  manual: true,
  compose: (post, media) => submitUrl(post, media),
  keys: [],
  dailyCap: 2,
  can: { analytics: false, comments: false, reply: false },
};
