import { call, expiry, query, PlatformError } from './http.js';

const HOST = 'https://graph.threads.com';
const api = (path) => `${HOST}/v1.0${path}`;

export default {
  id: 'threads',
  label: 'Threads',
  needs: 'Text posts only. Posts with pictures are posted by hand.',
  // Meta's app page makes the token, so nothing here needs a public web address or app keys.
  keys: [],
  form: {
    help: 'https://developers.facebook.com/apps',
    steps: ['1. Open your Meta app, Threads settings, then User Token Generator.', '2. Press Generate access token and paste it below.'],
    fields: [{ name: 'token', type: 'password', label: 'Your Threads token', placeholder: 'Token', autocomplete: 'off' }],
  },
  can: { analytics: true, comments: true, reply: true },
  compose: (post) => `https://www.threads.com/intent/post?text=${encodeURIComponent(post.text)}`,
  // Pictures and videos would need a public web address.
  byHand: (_post, media) => media.length > 0,

  async connectWithForm({ config }, { token }) {
    const access = String(token || '').trim();
    if (!access) throw new PlatformError('Paste the token first.');
    const me = await call(config, api('/me?fields=id,username'), { token: access });
    // Tokens from that page last 60 days; they are renewed before then while the app is open.
    return { tokens: { access, expiresAt: expiry(60 * 86400) }, account: { id: String(me.id), name: `@${me.username}`, meta: {} } };
  },

  async refresh({ config }, _account, tokens) {
    const next = await call(config, `${HOST}/refresh_access_token?${query({ grant_type: 'th_refresh_token', access_token: tokens.access })}`);
    return { access: next.access_token, expiresAt: expiry(next.expires_in) };
  },

  async publish(ctx, account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    const create = (form) => call(config, api(`/${account.id}/threads`), { method: 'POST', token, form });
    if (media.length) throw new PlatformError('Only text posts can be sent to Threads from your computer.');
    const container = await create({ media_type: 'TEXT', text: post.text, reply_to_id: post.replyTo });
    const published = await call(config, api(`/${account.id}/threads_publish`), { method: 'POST', token, form: { creation_id: container.id } });
    const info = await call(config, api(`/${published.id}?fields=permalink`), { token }).catch(() => ({}));
    return { remoteId: published.id, url: info.permalink };
  },

  async metrics({ config }, account, tokens, posts) {
    const token = tokens.access;
    const value = (m) => m.values?.[0]?.value ?? m.total_value?.value;
    const followers = await call(config, api(`/${account.id}/threads_insights?metric=followers_count`), { token }).catch(() => null);
    const out = { account: { followers: followers?.data?.[0] ? value(followers.data[0]) : undefined }, posts: {} };
    for (const post of posts) {
      const res = await call(config, api(`/${post.remoteId}/insights?metric=views,likes,replies,reposts,quotes`), { token }).catch((e) => ({ error: e.message }));
      out.posts[post.id] = res.data ? Object.fromEntries(res.data.map((m) => [m.name, value(m)])) : { unavailable: res.error };
    }
    return out;
  },

  async comments({ config }, _account, tokens, post) {
    const res = await call(config, api(`/${post.remoteId}/replies?fields=id,text,username,timestamp`), { token: tokens.access });
    return (res.data || []).map((c) => ({ id: c.id, author: c.username, text: c.text, at: c.timestamp }));
  },
};
