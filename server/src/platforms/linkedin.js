import { call, expiry, poll, query, PlatformError } from './http.js';
import { jpegsToPdf } from '../pdf.js';
import { isDocument } from '../rules.js';

const API = 'https://api.linkedin.com';
const headers = (config) => ({ 'Linkedin-Version': config.linkedinVersion, 'X-Restli-Protocol-Version': '2.0.0' });

// LinkedIn's "little text" format: unescaped brackets and similar silently cut a post short.
// Hashtags are left alone so they stay clickable.
export const littleText = (text) => text.replace(/[\\|{}@[\]()<>*_~]|#(?![\p{L}\p{N}])/gu, '\\$&');

export default {
  id: 'linkedin',
  label: 'LinkedIn',
  needs: 'Your profile. Sign in again every 60 days.',
  keys: ['LINKEDIN_CLIENT_ID', 'LINKEDIN_CLIENT_SECRET'],
  can: { analytics: false, comments: false, reply: false },

  authorizeUrl: ({ config }, { redirectUri, state }) =>
    `https://www.linkedin.com/oauth/v2/authorization?${query({ response_type: 'code', client_id: config.env.LINKEDIN_CLIENT_ID, redirect_uri: redirectUri, state, scope: 'openid profile w_member_social' })}`,

  async exchange({ config }, { code, redirectUri }) {
    const res = await call(config, 'https://www.linkedin.com/oauth/v2/accessToken', {
      method: 'POST',
      form: { grant_type: 'authorization_code', code, redirect_uri: redirectUri, client_id: config.env.LINKEDIN_CLIENT_ID, client_secret: config.env.LINKEDIN_CLIENT_SECRET },
    });
    const me = await call(config, `${API}/v2/userinfo`, { token: res.access_token });
    return { tokens: { access: res.access_token, expiresAt: expiry(res.expires_in) }, account: { id: me.sub, name: me.name, meta: {} } };
  },

  async publish(ctx, account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    const owner = `urn:li:person:${account.id}`;
    const rest = (path, options) => call(config, `${API}/rest${path}`, { token, ...options, headers: headers(config) });
    let content;
    const [first] = media;
    if (isDocument(post)) {
      // The pictures become the pages of one PDF, which LinkedIn shows as a swipeable post.
      const pdf = jpegsToPdf(await Promise.all(media.map((m) => ctx.bytesFor(m))));
      const init = await rest('/documents?action=initializeUpload', { method: 'POST', json: { initializeUploadRequest: { owner } } });
      await call(config, init.value.uploadUrl, { method: 'PUT', token, headers: { 'Content-Type': 'application/pdf' }, body: pdf, timeoutMs: 600_000 });
      await poll(config, async () => {
        // A posting-only sign-in may not be allowed to look the document up; then give it a moment and carry on.
        const found = await rest(`/documents/${encodeURIComponent(init.value.document)}`, {}).catch((e) => (e.status === 403 ? { status: 'UNSEEN' } : Promise.reject(e)));
        if (found.status === 'PROCESSING_FAILED') throw new PlatformError('LinkedIn could not process the document.');
        return found.status === 'AVAILABLE' || found.status === 'UNSEEN';
      });
      content = { media: { id: init.value.document, title: post.options.title.slice(0, 100) } };
    } else if (first?.kind === 'image') {
      const images = [];
      for (const m of media) {
        const init = await rest('/images?action=initializeUpload', { method: 'POST', json: { initializeUploadRequest: { owner } } });
        await call(config, init.value.uploadUrl, { method: 'PUT', token, headers: { 'Content-Type': m.mime }, body: await ctx.bytesFor(m), timeoutMs: 600_000 });
        images.push(init.value.image);
      }
      const altText = post.options.alt;
      content = images.length === 1 ? { media: { id: images[0], altText } } : { multiImage: { images: images.map((id) => ({ id, altText })) } };
    } else if (first?.kind === 'video') {
      const init = await rest('/videos?action=initializeUpload', { method: 'POST', json: { initializeUploadRequest: { owner, fileSizeBytes: first.size, uploadCaptions: false, uploadThumbnail: false } } });
      const bytes = await ctx.bytesFor(first);
      const uploadedPartIds = [];
      for (const part of init.value.uploadInstructions) {
        const res = await call(config, part.uploadUrl, { method: 'PUT', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes.subarray(part.firstByte, part.lastByte + 1), expect: 'response', timeoutMs: 600_000 });
        uploadedPartIds.push(res.headers.get('etag'));
      }
      await rest('/videos?action=finalizeUpload', { method: 'POST', json: { finalizeUploadRequest: { video: init.value.video, uploadToken: init.value.uploadToken, uploadedPartIds } } });
      await poll(config, async () => {
        const video = await rest(`/videos/${encodeURIComponent(init.value.video)}`, {});
        if (video.status === 'PROCESSING_FAILED') throw new PlatformError('LinkedIn could not process the video.');
        return video.status === 'AVAILABLE';
      });
      content = { media: { id: init.value.video, title: post.options.title || 'Video' } };
    } else if (post.options.link) {
      content = { article: { source: post.options.link, title: post.options.title || post.options.link } };
    }
    const res = await rest('/posts', {
      method: 'POST',
      json: {
        author: owner,
        commentary: littleText(post.text),
        visibility: 'PUBLIC',
        distribution: { feedDistribution: 'MAIN_FEED', targetEntities: [], thirdPartyDistributionChannels: [] },
        content,
        lifecycleState: 'PUBLISHED',
        isReshareDisabledByAuthor: false,
      },
      expect: 'response',
    });
    const id = res.headers.get('x-restli-id');
    return { remoteId: id, url: id ? `https://www.linkedin.com/feed/update/${id}` : undefined };
  },
};
