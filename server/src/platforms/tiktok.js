import { call, expiry, query, PlatformError } from './http.js';

const API = 'https://open.tiktokapis.com/v2';
const MB = 1024 * 1024;
const app = (config) => ({ client_key: config.env.TIKTOK_CLIENT_KEY, client_secret: config.env.TIKTOK_CLIENT_SECRET });

// TikTok rule: one piece up to 64 MB, otherwise equal pieces with the remainder in the last one.
export function chunkPlan(size) {
  if (size <= 64 * MB) return { chunk_size: size, total_chunk_count: 1 };
  const chunk_size = 32 * MB;
  return { chunk_size, total_chunk_count: Math.floor(size / chunk_size) };
}

export default {
  id: 'tiktok',
  label: 'TikTok',
  needs: 'Until TikTok reviews this app, you tap Post in TikTok.',
  keys: ['TIKTOK_CLIENT_KEY', 'TIKTOK_CLIENT_SECRET'],
  can: { analytics: true, comments: false, reply: false },
  pkce: true,
  compose: () => 'https://www.tiktok.com/upload',

  authorizeUrl: ({ config }, { redirectUri, state, challenge }) =>
    `https://www.tiktok.com/v2/auth/authorize/?${query({
      client_key: config.env.TIKTOK_CLIENT_KEY,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: ['user.info.basic', 'user.info.stats', 'video.list', 'video.upload', ...(config.tiktokAudited ? ['video.publish'] : [])].join(','),
      state,
      // TikTok's desktop sign-in allows localhost, and wants the challenge in hex.
      code_challenge: Buffer.from(challenge, 'base64url').toString('hex'),
      code_challenge_method: 'S256',
    })}`,

  async exchange({ config }, { code, redirectUri, verifier }) {
    const res = await call(config, `${API}/oauth/token/`, { method: 'POST', form: { ...app(config), code, grant_type: 'authorization_code', redirect_uri: redirectUri, code_verifier: verifier } });
    const me = await call(config, `${API}/user/info/?fields=open_id,display_name`, { token: res.access_token });
    return {
      tokens: { access: res.access_token, refresh: res.refresh_token, expiresAt: expiry(res.expires_in) },
      account: { id: res.open_id, name: me.data?.user?.display_name || 'TikTok account', meta: {} },
    };
  },

  async refresh({ config }, _account, tokens) {
    const res = await call(config, `${API}/oauth/token/`, { method: 'POST', form: { ...app(config), refresh_token: tokens.refresh, grant_type: 'refresh_token' } });
    return { access: res.access_token, refresh: res.refresh_token || tokens.refresh, expiresAt: expiry(res.expires_in) };
  },

  // What TikTok requires the approval screen to show before a direct post.
  async creatorInfo({ config }, tokens) {
    const res = await call(config, `${API}/post/publish/creator_info/query/`, { method: 'POST', token: tokens.access, json: {} });
    return res.data;
  },

  async publish(ctx, _account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    const video = media[0];
    if (!video || video.kind !== 'video') throw new PlatformError('TikTok posting here needs a video.');
    const direct = config.tiktokAudited;
    const source_info = { source: 'FILE_UPLOAD', video_size: video.size, ...chunkPlan(video.size) };
    let post_info;
    if (direct) {
      const o = post.options;
      if (!o.privacy) throw new PlatformError('TikTok needs you to choose who can watch, on the approval screen.');
      post_info = {
        title: post.text,
        privacy_level: o.privacy,
        disable_comment: !o.allowComment,
        disable_duet: !o.allowDuet,
        disable_stitch: !o.allowStitch,
        brand_organic_toggle: o.yourBrand === true,
        brand_content_toggle: o.brandedContent === true,
        is_aigc: o.syntheticMedia === true,
      };
    }
    const init = await call(config, `${API}/post/publish/${direct ? '' : 'inbox/'}video/init/`, { method: 'POST', token, json: { post_info, source_info } });
    const bytes = await ctx.bytesFor(video);
    for (let i = 0; i < source_info.total_chunk_count; i++) {
      const first = i * source_info.chunk_size;
      const last = i === source_info.total_chunk_count - 1 ? video.size - 1 : first + source_info.chunk_size - 1;
      await call(config, init.data.upload_url, {
        method: 'PUT',
        headers: { 'Content-Type': video.mime, 'Content-Range': `bytes ${first}-${last}/${video.size}` },
        body: bytes.subarray(first, last + 1),
        timeoutMs: 600_000,
      });
    }
    return {
      remoteId: init.data.publish_id,
      note: direct ? 'Sent to TikTok. It can take a few minutes to appear.' : 'In your TikTok inbox. Open the TikTok notification, paste the caption and tap Post.',
      inbox: !direct,
    };
  },

  async metrics({ config }, _account, tokens) {
    const token = tokens.access;
    const me = await call(config, `${API}/user/info/?fields=follower_count,likes_count,video_count`, { token });
    const list = await call(config, `${API}/video/list/?fields=id,title,view_count,like_count,comment_count,share_count,create_time`, { method: 'POST', token, json: { max_count: 20 } });
    // TikTok does not say which inbox upload became which video, so recent videos are listed as they are.
    return { account: me.data?.user || {}, posts: {}, recent: list.data?.videos || [] };
  },
};
