import { call, expiry, query, PlatformError } from './http.js';

const DATA = 'https://www.googleapis.com/youtube/v3';
const SCOPES = [
  'openid',
  'https://www.googleapis.com/auth/youtube.upload',
  'https://www.googleapis.com/auth/youtube.force-ssl', // read and answer comments on your videos
  'https://www.googleapis.com/auth/yt-analytics.readonly',
].join(' ');

const app = (config) => ({ client_id: config.env.GOOGLE_CLIENT_ID, client_secret: config.env.GOOGLE_CLIENT_SECRET });

export default {
  id: 'youtube',
  label: 'YouTube',
  needs: 'Videos and Shorts.',
  keys: ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'],
  can: { analytics: true, comments: true, reply: true },
  pkce: true,
  compose: () => 'https://studio.youtube.com/',

  authorizeUrl: ({ config }, { redirectUri, state, challenge }) =>
    `https://accounts.google.com/o/oauth2/v2/auth?${query({
      client_id: config.env.GOOGLE_CLIENT_ID,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: SCOPES,
      access_type: 'offline',
      prompt: 'consent',
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state,
    })}`,

  async exchange({ config }, { code, redirectUri, verifier }) {
    const res = await call(config, 'https://oauth2.googleapis.com/token', {
      method: 'POST',
      form: { ...app(config), code, redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier },
    });
    const channels = await call(config, `${DATA}/channels?part=snippet&mine=true`, { token: res.access_token });
    const person = await call(config, 'https://openidconnect.googleapis.com/v1/userinfo', { token: res.access_token });
    const channel = channels.items?.[0];
    if (!channel) throw new PlatformError('That Google account has no YouTube channel yet. Create one, then connect again.');
    return {
      tokens: { access: res.access_token, refresh: res.refresh_token, expiresAt: expiry(res.expires_in) },
      account: { id: channel.id, identity: person.sub, name: channel.snippet.title, meta: {} },
    };
  },

  async refresh({ config }, _account, tokens) {
    const res = await call(config, 'https://oauth2.googleapis.com/token', { method: 'POST', form: { ...app(config), refresh_token: tokens.refresh, grant_type: 'refresh_token' } });
    return { ...tokens, access: res.access_token, expiresAt: expiry(res.expires_in) };
  },

  async publish(ctx, _account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    if (post.replyTo) {
      const reply = await call(config, `${DATA}/comments?part=snippet`, { method: 'POST', token, json: { snippet: { parentId: post.replyTo, textOriginal: post.text } } });
      return { remoteId: reply.id };
    }
    const video = media[0];
    if (!video || video.kind !== 'video') throw new PlatformError('YouTube needs a video.');
    const { headers } = await call(config, 'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status', {
      method: 'POST',
      token,
      headers: { 'X-Upload-Content-Type': video.mime, 'X-Upload-Content-Length': String(video.size) },
      json: {
        snippet: { title: post.options.title, description: post.text, tags: post.options.tags, categoryId: post.options.categoryId || '22' },
        status: {
          privacyStatus: post.options.privacy || 'public',
          selfDeclaredMadeForKids: post.options.madeForKids === true,
          containsSyntheticMedia: post.options.syntheticMedia === true,
        },
      },
      expect: 'response',
    });
    const location = headers.get('location');
    if (!location) throw new PlatformError('YouTube did not return an upload address.');
    const done = await call(config, location, { method: 'PUT', token, headers: { 'Content-Type': video.mime }, body: await ctx.bytesFor(video), timeoutMs: 900_000 });
    return { remoteId: done.id, url: `https://www.youtube.com/watch?v=${done.id}` };
  },

  async metrics({ config }, account, tokens, posts) {
    const token = tokens.access;
    const channel = await call(config, `${DATA}/channels?part=statistics&id=${account.id}`, { token });
    const stats = channel.items?.[0]?.statistics || {};
    const out = { account: { subscribers: Number(stats.subscriberCount || 0), views: Number(stats.viewCount || 0), videos: Number(stats.videoCount || 0) }, posts: {} };
    if (posts.length) {
      const res = await call(config, `${DATA}/videos?part=statistics&id=${posts.map((p) => p.remoteId).slice(0, 50).join(',')}`, { token });
      for (const post of posts) {
        const item = res.items?.find((v) => v.id === post.remoteId);
        out.posts[post.id] = item ? { views: Number(item.statistics.viewCount || 0), likes: Number(item.statistics.likeCount || 0), comments: Number(item.statistics.commentCount || 0) } : { unavailable: 'not found' };
      }
    }
    const end = new Date().toISOString().slice(0, 10);
    const start = new Date(Date.now() - 28 * 86400_000).toISOString().slice(0, 10);
    const report = await call(config, `https://youtubeanalytics.googleapis.com/v2/reports?${query({ ids: 'channel==MINE', startDate: start, endDate: end, metrics: 'views,estimatedMinutesWatched,averageViewPercentage,subscribersGained' })}`, { token }).catch(() => null);
    if (report?.rows?.[0]) out.account.last28Days = Object.fromEntries(report.columnHeaders.map((h, i) => [h.name, report.rows[0][i]]));
    return out;
  },

  async comments({ config }, _account, tokens, post) {
    const res = await call(config, `${DATA}/commentThreads?part=snippet&videoId=${post.remoteId}&maxResults=50`, { token: tokens.access });
    return (res.items || []).map((t) => {
      const s = t.snippet.topLevelComment.snippet;
      return { id: t.id, author: s.authorDisplayName, text: s.textOriginal, at: s.publishedAt };
    });
  },
};
