import { call, expiry, poll, query, PlatformError } from './http.js';

const API = 'https://api.x.com/2';
const basic = (config) => ({ Authorization: `Basic ${Buffer.from(`${config.env.X_CLIENT_ID}:${config.env.X_CLIENT_SECRET}`).toString('base64')}` });

export default {
  id: 'x',
  label: 'X (Twitter)',
  needs: 'Your X account.',
  // X has no free tier: it bills the app's owner for every post and for reading results.
  paid: 'Paid: $0.015 a post, $0.20 with a link.',
  keys: ['X_CLIENT_ID', 'X_CLIENT_SECRET'],
  // Reading replies is paid search, and X wants prior written approval for AI-written reply bots.
  can: { analytics: true, comments: false, reply: false },
  pkce: true,
  compose: (post) => `https://x.com/intent/post?text=${encodeURIComponent(post.text)}`,

  authorizeUrl: ({ config }, { redirectUri, state, challenge }) =>
    `https://x.com/i/oauth2/authorize?${query({
      response_type: 'code',
      client_id: config.env.X_CLIENT_ID,
      redirect_uri: redirectUri,
      scope: 'tweet.read tweet.write users.read media.write offline.access',
      state,
      code_challenge: challenge,
      code_challenge_method: 'S256',
    })}`,

  async exchange({ config }, { code, redirectUri, verifier }) {
    const res = await call(config, `${API}/oauth2/token`, { method: 'POST', headers: basic(config), form: { grant_type: 'authorization_code', code, redirect_uri: redirectUri, code_verifier: verifier, client_id: config.env.X_CLIENT_ID } });
    const me = await call(config, `${API}/users/me`, { token: res.access_token });
    return { tokens: { access: res.access_token, refresh: res.refresh_token, expiresAt: expiry(res.expires_in) }, account: { id: me.data.id, name: `@${me.data.username}`, meta: {} } };
  },

  async refresh({ config }, _account, tokens) {
    const res = await call(config, `${API}/oauth2/token`, { method: 'POST', headers: basic(config), form: { grant_type: 'refresh_token', refresh_token: tokens.refresh, client_id: config.env.X_CLIENT_ID } });
    return { access: res.access_token, refresh: res.refresh_token || tokens.refresh, expiresAt: expiry(res.expires_in) };
  },

  async publish(ctx, _account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    const ids = [];
    for (const m of media.slice(0, 4)) {
      const category = m.kind === 'video' ? 'tweet_video' : m.mime === 'image/gif' ? 'tweet_gif' : 'tweet_image';
      const init = await call(config, `${API}/media/upload/initialize`, { method: 'POST', token, json: { media_type: m.mime, total_bytes: m.size, media_category: category } });
      const id = init.data.id;
      const bytes = await ctx.bytesFor(m);
      const piece = 4 * 1024 * 1024;
      for (let i = 0; i * piece < m.size; i++) {
        await call(config, `${API}/media/upload/${id}/append`, { method: 'POST', token, multipart: { segment_index: i, media: { bytes: bytes.subarray(i * piece, (i + 1) * piece), type: m.mime, name: m.name } } });
      }
      const done = await call(config, `${API}/media/upload/${id}/finalize`, { method: 'POST', token });
      if (done.data?.processing_info) {
        await poll(config, async () => {
          const status = await call(config, `${API}/media/upload?command=STATUS&media_id=${id}`, { token });
          const state = status.data?.processing_info?.state;
          if (state === 'failed') throw new PlatformError('X could not process the media.');
          return !state || state === 'succeeded';
        });
      }
      ids.push(id);
    }
    const res = await call(config, `${API}/tweets`, { method: 'POST', token, json: { text: post.text, media: ids.length ? { media_ids: ids } : undefined } });
    return { remoteId: res.data.id, url: `https://x.com/i/web/status/${res.data.id}` };
  },

  async metrics({ config }, _account, tokens, posts) {
    const token = tokens.access;
    const me = await call(config, `${API}/users/me?user.fields=public_metrics`, { token });
    const out = { account: me.data?.public_metrics || {}, posts: {} };
    if (posts.length) {
      const res = await call(config, `${API}/tweets?ids=${posts.map((p) => p.remoteId).slice(0, 100).join(',')}&tweet.fields=public_metrics`, { token });
      for (const post of posts) out.posts[post.id] = res.data?.find((t) => t.id === post.remoteId)?.public_metrics || { unavailable: 'not found' };
    }
    return out;
  },
};
