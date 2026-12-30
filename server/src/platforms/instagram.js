import { call, expiry, poll, query, PlatformError } from './http.js';
import { isTrial } from '../rules.js';

const HOST = 'https://graph.instagram.com';
const base = (config) => `${HOST}/${config.graphVersion}`;

// Watch time arrives in milliseconds; skip rate is the share who left in the first 3 seconds.
const tidyMetrics = (data) => Object.fromEntries(data.map(({ name, values }) => {
  const value = values?.[0]?.value;
  if (name === 'ig_reels_avg_watch_time') return ['watch_seconds', value == null ? value : Math.round(value / 100) / 10];
  if (name === 'reels_skip_rate') return ['skip_pct', value];
  return [name, value];
}));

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
    // What goes on the post itself, never on the pages of a carousel.
    const whole = {
      is_ai_generated: post.options.syntheticMedia ? true : undefined,
      collaborators: post.options.collaborators?.length ? JSON.stringify(post.options.collaborators) : undefined,
    };
    let container;
    if (media.length > 1) {
      const children = [];
      for (const m of media) {
        const child = await create({ ...source(m), is_carousel_item: true, media_type: m.kind === 'video' ? 'VIDEO' : undefined });
        await ready(child.id);
        children.push(child.id);
      }
      container = await create({ media_type: 'CAROUSEL', children: children.join(','), caption: post.text, ...whole });
    } else {
      const [m] = media;
      // A trial reel is shown to non-followers first; "auto" lets Instagram pass it on to followers if it does well.
      const trial = isTrial(post) ? JSON.stringify({ graduation_strategy: post.options.format === 'trial_auto' ? 'SS_PERFORMANCE' : 'MANUAL' }) : undefined;
      container = await create({ ...source(m), caption: story ? undefined : post.text, media_type: story ? 'STORIES' : m.kind === 'video' ? 'REELS' : undefined, trial_params: trial, alt_text: m.kind === 'image' && !story ? post.options.alt : undefined, ...whole });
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
      const story = post.options.format === 'story';
      const plain = story ? 'views,reach,shares' : 'views,reach,likes,comments,saved,shares';
      // Instagram refuses a whole request for one metric the post's type lacks.
      const extra = post.kind === 'video' && !story ? 'ig_reels_avg_watch_time,reels_skip_rate' : 'follows,profile_visits';
      const read = (metrics) => call(config, `${base(config)}/${post.remoteId}/insights?metric=${metrics}`, { token });
      const insights = await read(`${plain},${extra}`).catch(() => read(plain)).catch((e) => ({ error: e.message }));
      out.posts[post.id] = insights.data ? tidyMetrics(insights.data) : { unavailable: insights.error };
    }
    return out;
  },

  async comments({ config }, _account, tokens, post) {
    const res = await call(config, `${base(config)}/${post.remoteId}/comments?fields=id,text,username,timestamp`, { token: tokens.access });
    return (res.data || []).map((c) => ({ id: c.id, author: c.username, text: c.text, at: c.timestamp }));
  },
};
