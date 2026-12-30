// Turns raw platform numbers into the few comparisons worth acting on. A post is judged only against
// the person's own posts of the same shape, by the middle value, never an average or someone else's figure.

const DAY = 86400_000;
// Most views arrive in the first days; before that a post cannot be judged yet.
const SETTLED_AFTER = { linkedin: 7 };
const SEEN_BY = ['reach', 'views', 'impressions'];
const ENOUGH = 5;

export function shape(media) {
  if (!media.length) return 'text';
  if (media.some((m) => m?.kind === 'video')) return 'video';
  return media.length > 1 ? 'carousel' : 'image';
}

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};
const round = (n, places = 1) => Math.round(n * 10 ** places) / 10 ** places;

// posts: [{ id, at (ms), kind, results }]. Returns, per post id, only what could be worked out.
export function score(posts, platform, now = Date.now()) {
  const settled = (p) => now - p.at >= (SETTLED_AFTER[platform] || 3) * DAY;
  const groups = new Map();
  for (const post of posts) {
    const key = SEEN_BY.find((name) => Number.isFinite(post.results?.[name]));
    if (!key || !settled(post)) continue;
    const group = `${post.kind}:${key}`;
    groups.set(group, [...(groups.get(group) || []), post.results[key]]);
  }
  const out = {};
  for (const post of posts) {
    const results = post.results || {};
    const key = SEEN_BY.find((name) => Number.isFinite(results[name]));
    const extra = {};
    if (!settled(post)) extra.too_early = true;
    if (results.reach > 0) {
      if (Number.isFinite(results.shares)) extra.shares_pct = round((results.shares / results.reach) * 100, 2);
      const saves = results.saved ?? results.saves;
      if (Number.isFinite(saves)) extra.saves_pct = round((saves / results.reach) * 100, 2);
    }
    const others = groups.get(`${post.kind}:${key}`) || [];
    if (settled(post) && others.length >= ENOUGH) {
      const usual = median(others);
      if (usual > 0) extra.times_usual = round(results[key] / usual);
    }
    out[post.id] = extra;
  }
  return out;
}
