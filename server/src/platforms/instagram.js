import { call, expiry, poll, query, PlatformError } from './http.js';

const HOST = 'https://graph.instagram.com';
const base = (config) => `${HOST}/${config.graphVersion}`;

export default {
  id: 'instagram',
  label: 'Instagram',
  needs: 'Creator or Business account (free to switch).',
  // Works only with this server online on an https address.
  online: true,
  keys: ['INSTAGRAM_APP_ID', 'INSTAGRAM_APP_SECRET'],
  can: { analytics: true, comments: true, reply: true },

  authorizeUrl: ({ config }, { redirectUri, state }) =>
    `https://www.instagram.com/oauth/authorize?${query({
      client_id: config.env.INSTAGRAM_APP_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'instagram_business_basic,instagram_business_content_publish,instagram_business_manage_comments,instagram_business_manage_insights',
      state,
    })}`,

  async exchange({ config }, { code, redirectUri }) {
    const short = await call(config, 'https://api.instagram.com/oauth/access_token', {
      method: 'POST',
      form: { client_id: config.env.INSTAGRAM_APP_ID, client_secret: config.env.INSTAGRAM_APP_SECRET, grant_type: 'authorization_code', redirect_uri: redirectUri, code },
    });
    const long = await call(config, `${HOST}/access_token?${query({ grant_type: 'ig_exchange_token', client_secret: config.env.INSTAGRAM_APP_SECRET, access_token: short.access_token })}`);
    const me = await call(config, `${base(config)}/me?fields=user_id,username,account_type`, { token: long.access_token });
    return {
      tokens: { access: long.access_token, expiresAt: expiry(long.expires_in) },
      account: { id: String(me.user_id || me.id), name: `@${me.username}`, meta: { type: me.account_type } },
    };
  },

  async refresh({ config }, _account, tokens) {
    const next = await call(config, `${HOST}/refresh_access_token?${query({ grant_type: 'ig_refresh_token', access_token: tokens.access })}`);
    return { access: next.access_token, expiresAt: expiry(next.expires_in) };
  },

  async publish(ctx, account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    if (post.replyTo) {
      const reply = await call(config, `${base(config)}/${post.replyTo}/replies`, { method: 'POST', token, form: { message: post.text } });
      return { remoteId: reply.id };
    }
    if (!media.length) throw new PlatformError('Instagram needs a photo or video.');
    const create = (form) => call(config, `${base(config)}/${account.id}/media`, { method: 'POST', token, form });
    const ready = (id) =>
      poll(config, async () => {
        const status = await call(config, `${base(config)}/${id}?fields=status_code`, { token });
        if (status.status_code === 'ERROR' || status.status_code === 'EXPIRED') throw new PlatformError(`Instagram could not process the media (${status.status_code}).`);
        return status.status_code === 'FINISHED';
      });
    const source = (m) => (m.kind === 'video' ? { video_url: ctx.publicUrlFor(m) } : { image_url: ctx.publicUrlFor(m) });
    const story = post.options.format === 'story';
    let container;
    if (media.length > 1) {
      const children = [];
      for (const m of media) {
        const child = await create({ ...source(m), is_carousel_item: true, media_type: m.kind === 'video' ? 'VIDEO' : undefined });
        await ready(child.id);
        children.push(child.id);
      }
      container = await create({ media_type: 'CAROUSEL', children: children.join(','), caption: post.text });
    } else {
      const [m] = media;
      container = await create({ ...source(m), caption: story ? undefined : post.text, media_type: story ? 'STORIES' : m.kind === 'video' ? 'REELS' : undefined });
    }
    await ready(container.id);
    const published = await call(config, `${base(config)}/${account.id}/media_publish`, { method: 'POST', token, form: { creation_id: container.id } });
    const info = await call(config, `${base(config)}/${published.id}?fields=permalink`, { token }).catch(() => ({}));
    return { remoteId: published.id, url: info.permalink };
  },

  async metrics({ config }, _account, tokens, posts) {
    const token = tokens.access;
    const me = await call(config, `${base(config)}/me?fields=followers_count,media_count`, { token });
    const out = { account: { followers: me.followers_count, posts: me.media_count }, posts: {} };
    for (const post of posts) {
      const insights = await call(config, `${base(config)}/${post.remoteId}/insights?metric=views,reach,likes,comments,saved,shares`, { token }).catch((e) => ({ error: e.message }));
      out.posts[post.id] = insights.data ? Object.fromEntries(insights.data.map((m) => [m.name, m.values?.[0]?.value])) : { unavailable: insights.error };
    }
    return out;
  },

  async comments({ config }, _account, tokens, post) {
    const res = await call(config, `${base(config)}/${post.remoteId}/comments?fields=id,text,username,timestamp`, { token: tokens.access });
    return (res.data || []).map((c) => ({ id: c.id, author: c.username, text: c.text, at: c.timestamp }));
  },
};
