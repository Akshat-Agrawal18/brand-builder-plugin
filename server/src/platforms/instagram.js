import { call, expiry, poll, query, PlatformError } from './http.js';
import { isTrial } from '../rules.js';

// Instagram through Facebook Login: the one official route that takes a video file straight
// from this computer, so nothing has to be hosted online. It needs a Facebook Page linked to
// the Instagram account. Photos and carousels need a public web address, so those are posted by hand.
const graph = (config, path) => `https://graph.facebook.com/${config.graphVersion}${path}`;
const SCOPES = 'instagram_basic,instagram_content_publish,instagram_manage_comments,instagram_manage_insights,pages_show_list,pages_read_engagement';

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
  needs: 'Creator or Business account, linked to a Facebook Page. Videos only.',
  keys: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
  can: { analytics: true, comments: true, reply: true },
  compose: () => 'https://www.instagram.com/',
  byHand: (_post, media) => !(media.length === 1 && media[0]?.kind === 'video'),

  authorizeUrl: ({ config }, { redirectUri, state }) =>
    `https://www.facebook.com/${config.graphVersion}/dialog/oauth?${query({
      client_id: config.env.FACEBOOK_APP_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      state,
      // Facebook Login for Business takes its permissions from a saved configuration.
      ...(config.env.INSTAGRAM_CONFIG_ID ? { config_id: config.env.INSTAGRAM_CONFIG_ID } : { scope: SCOPES }),
    })}`,

  async exchange({ config }, { code, redirectUri }) {
    const app = { client_id: config.env.FACEBOOK_APP_ID, client_secret: config.env.FACEBOOK_APP_SECRET };
    const short = await call(config, graph(config, `/oauth/access_token?${query({ ...app, redirect_uri: redirectUri, code })}`));
    const long = await call(config, graph(config, `/oauth/access_token?${query({ ...app, grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token })}`));
    const res = await call(config, graph(config, '/me/accounts?fields=access_token,instagram_business_account{id,username}&limit=50'), { token: long.access_token });
    const page = (res.data || []).find((p) => p.instagram_business_account);
    if (!page) throw new PlatformError('No Instagram account is linked to a Facebook Page of yours. Switch Instagram to Creator or Business, link it to a Page, then connect again.');
    const { id, username } = page.instagram_business_account;
    return {
      // A Page token taken from a long-lived user token does not expire on a timer.
      tokens: { access: page.access_token, expiresAt: null, userExpiresAt: expiry(long.expires_in) },
      account: { id: String(id), name: `@${username}`, meta: {} },
    };
  },

  async publish(ctx, account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    if (post.replyTo) {
      const reply = await call(config, graph(config, `/${post.replyTo}/replies`), { method: 'POST', token, form: { message: post.text } });
      return { remoteId: reply.id };
    }
    const [video] = media;
    if (media.length !== 1 || video.kind !== 'video') throw new PlatformError('Only a single video can be sent to Instagram from your computer.');
    const story = post.options.format === 'story';
    // A trial reel is shown to non-followers first; "auto" lets Instagram pass it on to followers if it does well.
    const trial = isTrial(post) ? JSON.stringify({ graduation_strategy: post.options.format === 'trial_auto' ? 'SS_PERFORMANCE' : 'MANUAL' }) : undefined;
    const container = await call(config, graph(config, `/${account.id}/media`), {
      method: 'POST',
      token,
      form: {
        media_type: story ? 'STORIES' : 'REELS',
        upload_type: 'resumable',
        caption: story ? undefined : post.text,
        trial_params: trial,
        is_ai_generated: post.options.syntheticMedia ? true : undefined,
        collaborators: post.options.collaborators?.length ? JSON.stringify(post.options.collaborators) : undefined,
      },
    });
    await call(config, `https://rupload.facebook.com/ig-api-upload/${config.graphVersion}/${container.id}`, {
      method: 'POST',
      headers: { Authorization: `OAuth ${token}`, offset: '0', file_size: String(video.size), 'Content-Type': 'application/octet-stream' },
      body: await ctx.bytesFor(video),
      timeoutMs: 600_000,
    });
    await poll(config, async () => {
      const status = await call(config, graph(config, `/${container.id}?fields=status_code`), { token });
      if (status.status_code === 'ERROR' || status.status_code === 'EXPIRED') throw new PlatformError(`Instagram could not process the video (${status.status_code}).`);
      return status.status_code === 'FINISHED';
    });
    const published = await call(config, graph(config, `/${account.id}/media_publish`), { method: 'POST', token, form: { creation_id: container.id } });
    const info = await call(config, graph(config, `/${published.id}?fields=permalink`), { token }).catch(() => ({}));
    return { remoteId: published.id, url: info.permalink };
  },

  async metrics({ config }, account, tokens, posts) {
    const token = tokens.access;
    const me = await call(config, graph(config, `/${account.id}?fields=followers_count,media_count`), { token });
    const out = { account: { followers: me.followers_count, posts: me.media_count }, posts: {} };
    for (const post of posts) {
      const story = post.options.format === 'story';
      const plain = story ? 'views,reach,shares' : 'views,reach,likes,comments,saved,shares';
      // Instagram refuses a whole request for one metric the post's type lacks.
      const extra = post.kind === 'video' && !story ? 'ig_reels_avg_watch_time,reels_skip_rate' : 'follows,profile_visits';
      const read = (metrics) => call(config, graph(config, `/${post.remoteId}/insights?metric=${metrics}`), { token });
      const insights = await read(`${plain},${extra}`).catch(() => read(plain)).catch((e) => ({ error: e.message }));
      out.posts[post.id] = insights.data ? tidyMetrics(insights.data) : { unavailable: insights.error };
    }
    return out;
  },

  async comments({ config }, _account, tokens, post) {
    const res = await call(config, graph(config, `/${post.remoteId}/comments?fields=id,text,username,timestamp`), { token: tokens.access });
    return (res.data || []).map((c) => ({ id: c.id, author: c.username, text: c.text, at: c.timestamp }));
  },
};
