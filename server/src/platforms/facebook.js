import { call, expiry, query, PlatformError } from './http.js';

const graph = (config, path) => `https://graph.facebook.com/${config.graphVersion}${path}`;
const reelShaped = (m) => m.duration >= 3 && m.duration <= 90 && m.width && m.height && Math.abs(m.width / m.height - 9 / 16) < 0.02;

export default {
  id: 'facebook',
  label: 'Facebook Page',
  needs: 'A Page you manage, not your personal profile.',
  keys: ['FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET'],
  compose: () => 'https://www.facebook.com/',
  can: { analytics: true, comments: true, reply: true },

  authorizeUrl: ({ config }, { redirectUri, state }) =>
    `https://www.facebook.com/${config.graphVersion}/dialog/oauth?${query({
      client_id: config.env.FACEBOOK_APP_ID,
      redirect_uri: redirectUri,
      state,
      scope: 'pages_show_list,pages_read_engagement,pages_read_user_content,pages_manage_posts,pages_manage_engagement,read_insights',
    })}`,

  async exchange({ config }, { code, redirectUri }) {
    const app = { client_id: config.env.FACEBOOK_APP_ID, client_secret: config.env.FACEBOOK_APP_SECRET };
    const short = await call(config, graph(config, `/oauth/access_token?${query({ ...app, redirect_uri: redirectUri, code })}`));
    const long = await call(config, graph(config, `/oauth/access_token?${query({ ...app, grant_type: 'fb_exchange_token', fb_exchange_token: short.access_token })}`));
    const person = await call(config, graph(config, '/me?fields=id'), { token: long.access_token });
    const res = await call(config, graph(config, '/me/accounts?fields=id,name,access_token&limit=50'), { token: long.access_token });
    const pages = res.data || [];
    if (!pages.length) throw new PlatformError('No Facebook Page found. Create a Page first, then connect again and select it.');
    return {
      // Page tokens taken from a long-lived user token do not expire on a timer.
      tokens: { pages: Object.fromEntries(pages.map((p) => [p.id, p.access_token])), expiresAt: null, userExpiresAt: expiry(long.expires_in) },
      account: { id: pages[0].id, identity: person.id, name: pages[0].name, meta: { pages: pages.map((p) => ({ id: p.id, name: p.name })) } },
    };
  },

  async publish(ctx, account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.pages[account.id];
    if (!token) throw new PlatformError('Pick the Page again on the Connect screen.', { needsReconnect: true });
    const page = account.id;
    if (post.replyTo) {
      const reply = await call(config, graph(config, `/${post.replyTo}/comments`), { method: 'POST', token, form: { message: post.text } });
      return { remoteId: reply.id };
    }
    const link = (id) => `https://www.facebook.com/${id}`;
    if (!media.length) {
      const res = await call(config, graph(config, `/${page}/feed`), { method: 'POST', token, form: { message: post.text, link: post.options.link } });
      return { remoteId: res.id, url: link(res.id) };
    }
    const file = async (m) => ({ bytes: await ctx.bytesFor(m), type: m.mime, name: m.name });
    const [first] = media;
    if (first.kind === 'video') {
      if (reelShaped(first)) {
        const start = await call(config, graph(config, `/${page}/video_reels`), { method: 'POST', token, form: { upload_phase: 'start' } });
        await call(config, start.upload_url || `https://rupload.facebook.com/video-upload/${start.video_id}`, {
          method: 'POST',
          headers: { Authorization: `OAuth ${token}`, offset: '0', file_size: String(first.size), 'Content-Type': 'application/octet-stream' },
          body: await ctx.bytesFor(first),
          timeoutMs: 600_000,
        });
        await call(config, graph(config, `/${page}/video_reels`), { method: 'POST', token, form: { upload_phase: 'finish', video_id: start.video_id, video_state: 'PUBLISHED', description: post.text } });
        return { remoteId: start.video_id, url: link(`reel/${start.video_id}`) };
      }
      const res = await call(config, graph(config, `/${page}/videos`), { method: 'POST', token, multipart: { description: post.text, title: post.options.title, source: await file(first) }, timeoutMs: 600_000 });
      return { remoteId: res.id, url: link(res.id) };
    }
    if (media.length === 1) {
      const res = await call(config, graph(config, `/${page}/photos`), { method: 'POST', token, multipart: { caption: post.text, source: await file(first) } });
      const id = res.post_id || res.id;
      return { remoteId: id, url: link(id) };
    }
    const attached = [];
    for (const m of media) {
      const photo = await call(config, graph(config, `/${page}/photos`), { method: 'POST', token, multipart: { published: 'false', source: await file(m) } });
      attached.push({ media_fbid: photo.id });
    }
    const res = await call(config, graph(config, `/${page}/feed`), { method: 'POST', token, json: { message: post.text, attached_media: attached } });
    return { remoteId: res.id, url: link(res.id) };
  },

  async metrics({ config }, account, tokens, posts) {
    const token = tokens.pages[account.id];
    const page = await call(config, graph(config, `/${account.id}?fields=followers_count,fan_count`), { token });
    const out = { account: { followers: page.followers_count ?? page.fan_count }, posts: {} };
    for (const post of posts) {
      const res = await call(config, graph(config, `/${post.remoteId}?fields=reactions.summary(true).limit(0),comments.summary(true).limit(0),shares`), { token }).catch((e) => ({ unavailable: e.message }));
      out.posts[post.id] = res.unavailable ? res : { reactions: res.reactions?.summary?.total_count, comments: res.comments?.summary?.total_count, shares: res.shares?.count ?? 0 };
    }
    return out;
  },

  async comments({ config }, account, tokens, post) {
    const res = await call(config, graph(config, `/${post.remoteId}/comments?fields=id,message,from,created_time`), { token: tokens.pages[account.id] });
    return (res.data || []).map((c) => ({ id: c.id, author: c.from?.name, text: c.message, at: c.created_time }));
  },
};
