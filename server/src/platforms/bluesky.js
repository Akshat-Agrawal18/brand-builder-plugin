import { call, poll, query, PlatformError } from './http.js';
import { assertPublicHost } from '../net.js';

const ENTRY = 'https://bsky.social';
const VIDEO = 'https://video.bsky.app';

const rpc = (pds, method) => `${pds}/xrpc/${method}`;
const webUrl = (handle, uri) => `https://bsky.app/profile/${handle}/post/${uri.split('/').pop()}`;

// Links and hashtags are only clickable when their byte positions are spelled out.
export function facets(text) {
  const out = [];
  const bytes = (i) => Buffer.byteLength(text.slice(0, i), 'utf8');
  for (const match of text.matchAll(/https?:\/\/[^\s<>()]+[^\s<>().,!?;:'"]/g)) {
    out.push({ index: { byteStart: bytes(match.index), byteEnd: bytes(match.index + match[0].length) }, features: [{ $type: 'app.bsky.richtext.facet#link', uri: match[0] }] });
  }
  for (const match of text.matchAll(/(?<=^|\s)#([\p{L}\p{N}_]+)/gu)) {
    out.push({ index: { byteStart: bytes(match.index), byteEnd: bytes(match.index + match[0].length) }, features: [{ $type: 'app.bsky.richtext.facet#tag', tag: match[1] }] });
  }
  return out;
}

async function pdsFor(config, handle) {
  const { did } = await call(config, `${ENTRY}/xrpc/com.atproto.identity.resolveHandle?${query({ handle })}`);
  if (!did.startsWith('did:plc:')) return ENTRY;
  const doc = await call(config, `https://plc.directory/${did}`);
  const endpoint = doc.service?.find((s) => s.id === '#atproto_pds')?.serviceEndpoint || ENTRY;
  if (!config.testApiBase) await assertPublicHost(endpoint);
  return endpoint;
}

export default {
  id: 'bluesky',
  label: 'Bluesky',
  needs: 'Uses an app password, never your main one.',
  keys: [],
  can: { analytics: true, comments: true, reply: true },
  // Connects with a small form instead of a redirect.
  form: {
    help: 'https://bsky.app/settings/app-passwords',
    steps: ['1. Tap here to make an app password', '2. Paste it below.'],
    fields: [
      { name: 'handle', type: 'text', label: 'Your handle', placeholder: 'name.bsky.social', autocomplete: 'username' },
      { name: 'password', type: 'password', label: 'App password', placeholder: 'xxxx-xxxx-xxxx-xxxx', autocomplete: 'off' },
    ],
  },
  compose: (post) => `https://bsky.app/intent/compose?text=${encodeURIComponent(post.text)}`,

  async connectWithForm({ config }, { handle, password }) {
    let name = String(handle || '').trim().replace(/^(https?:\/\/bsky\.app\/profile\/|@)/i, '').replace(/\/$/, '').toLowerCase();
    if (name && !name.includes('.')) name += '.bsky.social';
    password = String(password || '').replace(/\s/g, '');
    if (!/^[a-z0-9.-]+$/i.test(name)) throw new PlatformError('Type your handle, like name.bsky.social.');
    if (!/^[a-z0-9]{4}(-[a-z0-9]{4}){3}$/i.test(password)) throw new PlatformError('That is not an app password. It looks like xxxx-xxxx-xxxx-xxxx. Your main password is never needed.');
    const pds = await pdsFor(config, name);
    const session = await call(config, rpc(pds, 'com.atproto.server.createSession'), { method: 'POST', json: { identifier: name, password } });
    return { tokens: { access: session.accessJwt, refresh: session.refreshJwt, expiresAt: Date.now() + 90 * 60_000 }, account: { id: session.did, name: `@${session.handle}`, meta: { pds, handle: session.handle } } };
  },

  async refresh({ config }, account, tokens) {
    const session = await call(config, rpc(account.meta.pds, 'com.atproto.server.refreshSession'), { method: 'POST', token: tokens.refresh });
    return { access: session.accessJwt, refresh: session.refreshJwt, expiresAt: Date.now() + 90 * 60_000 };
  },

  async publish(ctx, account, tokens, post, media) {
    const { config } = ctx;
    const token = tokens.access;
    const { pds, handle } = account.meta;
    const record = { $type: 'app.bsky.feed.post', text: post.text, createdAt: new Date().toISOString() };
    const links = facets(post.text);
    if (links.length) record.facets = links;
    const [first] = media;
    if (first?.kind === 'image') {
      const images = [];
      for (const m of media.slice(0, 4)) {
        const { blob } = await call(config, rpc(pds, 'com.atproto.repo.uploadBlob'), { method: 'POST', token, headers: { 'Content-Type': m.mime }, body: await ctx.bytesFor(m) });
        images.push({ alt: post.options.alt || '', image: blob, aspectRatio: m.width ? { width: m.width, height: m.height } : undefined });
      }
      record.embed = { $type: 'app.bsky.embed.images', images };
    } else if (first?.kind === 'video') {
      const { token: upload } = await call(config, `${rpc(pds, 'com.atproto.server.getServiceAuth')}?${query({ aud: `did:web:${new URL(pds).host}`, lxm: 'com.atproto.repo.uploadBlob', exp: Math.floor(Date.now() / 1000) + 1800 })}`, { token });
      let job = await call(config, `${VIDEO}/xrpc/app.bsky.video.uploadVideo?${query({ did: account.id, name: first.name })}`, { method: 'POST', token: upload, headers: { 'Content-Type': first.mime }, body: await ctx.bytesFor(first), timeoutMs: 900_000 });
      job = job.jobStatus || job;
      const blob = job.blob || (await poll(config, async () => {
        const { jobStatus } = await call(config, `${VIDEO}/xrpc/app.bsky.video.getJobStatus?${query({ jobId: job.jobId })}`);
        if (jobStatus.state === 'JOB_STATE_FAILED') throw new PlatformError(`Bluesky could not process the video: ${jobStatus.error || jobStatus.message}`);
        return jobStatus.blob;
      }));
      record.embed = { $type: 'app.bsky.embed.video', video: blob, aspectRatio: first.width ? { width: first.width, height: first.height } : undefined };
    }
    if (post.replyTo) {
      const { thread } = await call(config, `${rpc(pds, 'app.bsky.feed.getPostThread')}?${query({ uri: post.replyTo, depth: 0 })}`, { token });
      const parent = { uri: thread.post.uri, cid: thread.post.cid };
      record.reply = { root: thread.post.record.reply?.root || parent, parent };
    }
    const res = await call(config, rpc(pds, 'com.atproto.repo.createRecord'), { method: 'POST', token, json: { repo: account.id, collection: 'app.bsky.feed.post', record } });
    return { remoteId: res.uri, url: webUrl(handle, res.uri) };
  },

  async metrics({ config }, account, tokens, posts) {
    const token = tokens.access;
    const { pds } = account.meta;
    const profile = await call(config, `${rpc(pds, 'app.bsky.actor.getProfile')}?${query({ actor: account.id })}`, { token });
    const out = { account: { followers: profile.followersCount, posts: profile.postsCount }, posts: {} };
    if (posts.length) {
      const uris = posts.slice(0, 25).map((p) => `uris=${encodeURIComponent(p.remoteId)}`).join('&');
      const res = await call(config, `${rpc(pds, 'app.bsky.feed.getPosts')}?${uris}`, { token });
      for (const post of posts) {
        const found = res.posts?.find((p) => p.uri === post.remoteId);
        out.posts[post.id] = found ? { likes: found.likeCount, reposts: found.repostCount, replies: found.replyCount, quotes: found.quoteCount } : { unavailable: 'not found' };
      }
    }
    return out;
  },

  async comments({ config }, account, tokens, post) {
    const { thread } = await call(config, `${rpc(account.meta.pds, 'app.bsky.feed.getPostThread')}?${query({ uri: post.remoteId, depth: 1 })}`, { token: tokens.access });
    return (thread.replies || []).map((r) => ({ id: r.post.uri, author: `@${r.post.author.handle}`, text: r.post.record.text, at: r.post.record.createdAt }));
  },
};
