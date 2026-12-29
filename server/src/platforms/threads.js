import { call, expiry, poll, query, PlatformError } from './http.js';

const HOST = 'https://graph.threads.com';
const api = (path) => `${HOST}/v1.0${path}`;

export default {
  id: 'threads',
  label: 'Threads',
  needs: 'Your Threads profile.',
  // Works only with this server online on an https address.
  online: true,
  keys: ['THREADS_APP_ID', 'THREADS_APP_SECRET'],
  can: { analytics: true, comments: true, reply: true },

  authorizeUrl: ({ config }, { redirectUri, state }) =>
    `https://threads.com/oauth/authorize?${query({
      client_id: config.env.THREADS_APP_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'threads_basic,threads_content_publish,threads_read_replies,threads_manage_replies,threads_manage_insights',
      state,
    })}`,

  async exchange({ config }, { code, redirectUri }) {
    const short = await call(config, `${HOST}/oauth/access_token`, {
      method: 'POST',
      form: { client_id: config.env.THREADS_APP_ID, client_secret: config.env.THREADS_APP_SECRET, code, grant_type: 'authorization_code', redirect_uri: redirectUri },
    });
    const long = await call(config, `${HOST}/access_token?${query({ grant_type: 'th_exchange_token', client_secret: config.env.THREADS_APP_SECRET, access_token: short.access_token })}`);
    const me = await call(config, api('/me?fields=id,username'), { token: long.access_token });
    return { tokens: { access: long.access_token, expiresAt: expiry(long.expires_in) }, account: { id: String(me.id), name: `@${me.username}`, meta: {} } };
  },

  async refresh({ config }, _account, tokens) {
    const next = await call(config, `${HOST}/refresh_access_token?${query({ grant_type: 'th_refresh_token', access_token: tokens.access })}`);
    return { access: next.access_token, expiresAt: expiry(next.expires_in) };
  },

  async publish(ctx, account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    const create = (form) => call(config, api(`/${account.id}/threads`), { method: 'POST', token, form });
    const ready = (id) =>
      poll(config, async () => {
        const res = await call(config, api(`/${id}?fields=status,error_message`), { token });
        if (res.status === 'ERROR' || res.status === 'EXPIRED') throw new PlatformError(`Threads could not process the media: ${res.error_message || res.status}`);
        return res.status === 'FINISHED';
      });
    const source = (m) => (m.kind === 'video' ? { media_type: 'VIDEO', video_url: ctx.publicUrlFor(m) } : { media_type: 'IMAGE', image_url: ctx.publicUrlFor(m) });
    let container;
    if (media.length > 1) {
      const children = [];
      for (const m of media) {
        const child = await create({ ...source(m), is_carousel_item: true });
        await ready(child.id);
        children.push(child.id);
      }
      container = await create({ media_type: 'CAROUSEL', children: children.join(','), text: post.text, reply_to_id: post.replyTo });
    } else {
      container = await create({ ...(media.length ? source(media[0]) : { media_type: 'TEXT' }), text: post.text, reply_to_id: post.replyTo });
    }
    if (media.length) await ready(container.id);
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
