import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { loadConfig } from './config.js';
import { platforms } from './platforms/index.js';

// Pretend versions of every platform, used by --demo and by the tests.
// Nothing here talks to a real service or a real account.
export async function startFakePlatforms({ calls = [] } = {}) {
  let n = 0;
  const id = (prefix) => `${prefix}${++n}`;
  const token = (name) => ({ access_token: `${name}-access-secret`, refresh_token: `${name}-refresh-secret`, expires_in: 3600 });
  const long = (name) => ({ access_token: `${name}-long-secret`, expires_in: 60 * 86400 });
  const ok = (data) => ({ data, error: { code: 'ok' } });
  const routes = [
    // sign-in screens
    ['GET', /(oauth\/authorize|v2\/auth\/authorize|dialog\/oauth|v2\/auth|oauth2\/authorize|oauth\/v2\/authorization|oauth2\/v2\/auth)\/?$/, ({ url }) => {
      const back = new URL(url.searchParams.get('redirect_uri'));
      back.searchParams.set('code', 'pretend-code');
      back.searchParams.set('state', url.searchParams.get('state'));
      return { status: 302, headers: { Location: back.href } };
    }],
    // Instagram
    ['POST', /^api\.instagram\.com\/oauth\/access_token/, () => token('ig')],
    ['GET', /^graph\.instagram\.com\/(refresh_)?access_(token)/, () => long('ig')],
    ['GET', /^graph\.instagram\.com\/[^/]+\/me$/, () => ({ user_id: '111', username: 'demo.creator', account_type: 'BUSINESS', followers_count: 1200, media_count: 14 })],
    ['POST', /^graph\.instagram\.com\/[^/]+\/\d+\/media$/, () => ({ id: id('igbox') })],
    ['POST', /^graph\.instagram\.com\/.*\/media_publish$/, () => ({ id: id('igmedia') })],
    ['POST', /^graph\.instagram\.com\/.*\/replies$/, () => ({ id: id('igreply') })],
    ['GET', /^graph\.instagram\.com\/.*\/insights$/, ({ url }) => {
      const numbers = { views: 900, reach: 600, likes: 41, saved: 9, shares: 6, ig_reels_avg_watch_time: 7400, reels_skip_rate: 48 };
      return { data: url.searchParams.get('metric').split(',').filter((name) => name in numbers).map((name) => ({ name, values: [{ value: numbers[name] }] })) };
    }],
    ['GET', /^graph\.instagram\.com\/.*\/comments$/, () => ({ data: [{ id: 'igc1', text: 'Love this', username: 'a.fan' }] })],
    ['GET', /^graph\.instagram\.com\//, () => ({ status_code: 'FINISHED', permalink: 'https://www.instagram.com/p/demo/' })],
    // Facebook
    ['GET', /^graph\.facebook\.com\/.*\/oauth\/access_token$/, () => long('fb')],
    ['GET', /^graph\.facebook\.com\/[^/]+\/me$/, () => ({ id: 'fb-person' })],
    ['GET', /^openidconnect\.googleapis\.com\//, () => ({ sub: 'google-person' })],
    ['GET', /^graph\.facebook\.com\/.*\/me\/accounts$/, () => ({ data: [{ id: '222', name: 'Demo Page', access_token: 'fb-page-secret' }, { id: '223', name: 'Second Page', access_token: 'fb-page2-secret' }] })],
    ['POST', /^graph\.facebook\.com\/.*\/video_reels$/, ({ body }) => (String(body).includes('upload_phase=start') ? { video_id: 'reel1', upload_url: 'https://rupload.facebook.com/video-upload/reel1' } : { success: true })],
    ['POST', /^rupload\.facebook\.com\//, () => ({ success: true })],
    ['POST', /^graph\.facebook\.com\/.*\/(feed|photos|videos|comments)$/, () => ({ id: id('222_') })],
    ['GET', /^graph\.facebook\.com\/.*\/comments$/, () => ({ data: [{ id: 'fbc1', message: 'Nice', from: { name: 'A Fan' } }] })],
    ['GET', /^graph\.facebook\.com\//, () => ({ followers_count: 300, reactions: { summary: { total_count: 12 } }, comments: { summary: { total_count: 1 } } })],
    // Threads
    ['POST', /^graph\.threads\.com\/oauth\/access_token/, () => token('th')],
    ['GET', /^graph\.threads\.com\/(refresh_)?access_token/, () => long('th')],
    ['GET', /^graph\.threads\.com\/v1\.0\/me$/, () => ({ id: '333', username: 'demo.creator' })],
    ['POST', /^graph\.threads\.com\/.*\/threads$/, () => ({ id: id('thbox') })],
    ['POST', /^graph\.threads\.com\/.*\/threads_publish$/, () => ({ id: id('thpost') })],
    ['GET', /^graph\.threads\.com\/.*\/(threads_)?insights$/, () => ({ data: [{ name: 'views', values: [{ value: 210 }] }] })],
    ['GET', /^graph\.threads\.com\/.*\/replies$/, () => ({ data: [{ id: 'thc1', text: 'Agreed', username: 'reader' }] })],
    ['GET', /^graph\.threads\.com\//, () => ({ status: 'FINISHED', permalink: 'https://www.threads.com/@demo/post/1' })],
    // YouTube
    ['POST', /^oauth2\.googleapis\.com\/token$/, () => token('yt')],
    ['GET', /^www\.googleapis\.com\/youtube\/v3\/channels$/, () => ({ items: [{ id: 'UCdemo', snippet: { title: 'Demo Channel' }, statistics: { subscriberCount: '87', viewCount: '4000', videoCount: '6' } }] })],
    ['POST', /^www\.googleapis\.com\/upload\/youtube\/v3\/videos$/, () => ({ status: 200, headers: { Location: 'https://www.googleapis.com/upload/session/1' }, body: {} })],
    ['PUT', /^www\.googleapis\.com\/upload\/session\//, () => ({ id: id('ytvideo') })],
    ['GET', /^www\.googleapis\.com\/youtube\/v3\/videos$/, ({ url }) => ({ items: url.searchParams.get('id').split(',').map((v) => ({ id: v, statistics: { viewCount: '55', likeCount: '4', commentCount: '1' } })) })],
    ['GET', /^www\.googleapis\.com\/youtube\/v3\/commentThreads$/, () => ({ items: [{ id: 'ytc1', snippet: { topLevelComment: { snippet: { authorDisplayName: 'Viewer', textOriginal: 'Great video' } } } }] })],
    ['POST', /^www\.googleapis\.com\/youtube\/v3\/comments$/, () => ({ id: id('ytreply') })],
    ['GET', /^youtubeanalytics\.googleapis\.com\//, () => ({ columnHeaders: [{ name: 'views' }], rows: [[1234]] })],
    // TikTok
    ['POST', /^open\.tiktokapis\.com\/v2\/oauth\/token\/$/, () => ({ ...token('tt'), open_id: 'tt-demo' })],
    ['GET', /^open\.tiktokapis\.com\/v2\/user\/info\/$/, () => ok({ user: { display_name: 'Demo TikTok', follower_count: 40 } })],
    ['POST', /^open\.tiktokapis\.com\/.*creator_info\/query\/$/, () => ok({ creator_nickname: 'Demo TikTok', privacy_level_options: ['PUBLIC_TO_EVERYONE', 'SELF_ONLY'], comment_disabled: false, duet_disabled: false, stitch_disabled: false })],
    ['POST', /^open\.tiktokapis\.com\/.*video\/init\/$/, () => ok({ publish_id: id('ttpub'), upload_url: 'https://open-upload.tiktokapis.com/upload/1' })],
    ['PUT', /^open-upload\.tiktokapis\.com\//, () => ({ status: 201, body: {} })],
    ['POST', /^open\.tiktokapis\.com\/v2\/video\/list\/$/, () => ok({ videos: [] })],
    // LinkedIn
    ['POST', /^www\.linkedin\.com\/oauth\/v2\/accessToken$/, () => ({ access_token: 'li-access-secret', expires_in: 60 * 86400 })],
    ['GET', /^api\.linkedin\.com\/v2\/userinfo$/, () => ({ sub: 'li-demo', name: 'Demo Person' })],
    ['POST', /^api\.linkedin\.com\/rest\/images$/, () => ({ value: { uploadUrl: 'https://www.linkedin.com/dms-uploads/image', image: 'urn:li:image:1' } })],
    ['POST', /^api\.linkedin\.com\/rest\/videos$/, ({ url, body }) => (url.searchParams.get('action') === 'initializeUpload' ? { value: { video: 'urn:li:video:1', uploadToken: '', uploadInstructions: [{ uploadUrl: 'https://www.linkedin.com/dms-uploads/video', firstByte: 0, lastByte: JSON.parse(body).initializeUploadRequest.fileSizeBytes - 1 }] } } : {})],
    ['POST', /^api\.linkedin\.com\/rest\/documents$/, () => ({ value: { uploadUrl: 'https://www.linkedin.com/dms-uploads/document', document: 'urn:li:document:1' } })],
    ['GET', /^api\.linkedin\.com\/rest\/documents\//, () => ({ status: 'AVAILABLE' })],
    ['PUT', /^www\.linkedin\.com\/dms-uploads\//, () => ({ status: 201, headers: { etag: 'etag-1' }, body: {} })],
    ['GET', /^api\.linkedin\.com\/rest\/videos\//, () => ({ status: 'AVAILABLE' })],
    ['POST', /^api\.linkedin\.com\/rest\/posts$/, () => ({ status: 201, headers: { 'x-restli-id': `urn:li:share:${++n}` }, body: {} })],
    // X
    ['POST', /^api\.x\.com\/2\/oauth2\/token$/, () => token('x')],
    ['GET', /^api\.x\.com\/2\/users\/me$/, () => ({ data: { id: 'x-demo', username: 'demo_creator', public_metrics: { followers_count: 66 } } })],
    ['POST', /^api\.x\.com\/2\/media\/upload\/initialize$/, () => ({ data: { id: id('xmedia') } })],
    ['POST', /^api\.x\.com\/2\/media\/upload\/[^/]+\/(append|finalize)$/, () => ({ data: {} })],
    ['POST', /^api\.x\.com\/2\/tweets$/, () => ({ data: { id: id('tweet') } })],
    ['GET', /^api\.x\.com\/2\/tweets$/, ({ url }) => ({ data: url.searchParams.get('ids').split(',').map((v) => ({ id: v, public_metrics: { like_count: 3 } })) })],
    // Bluesky
    ['GET', /identity\.resolveHandle$/, () => ({ did: 'did:plc:demo' })],
    ['GET', /^plc\.directory\//, () => ({ service: [{ id: '#atproto_pds', serviceEndpoint: 'https://pds.demo.test' }] })],
    ['POST', /server\.(createSession|refreshSession)$/, () => ({ accessJwt: 'bsky-access-secret', refreshJwt: 'bsky-refresh-secret', did: 'did:plc:demo', handle: 'demo.bsky.social' })],
    ['GET', /server\.getServiceAuth$/, () => ({ token: 'service-secret' })],
    ['POST', /repo\.uploadBlob$/, () => ({ blob: { $type: 'blob', ref: { $link: 'b' }, mimeType: 'image/jpeg', size: 1 } })],
    ['POST', /video\.uploadVideo$/, () => ({ jobId: 'job1', state: 'JOB_STATE_CREATED' })],
    ['GET', /video\.getJobStatus$/, () => ({ jobStatus: { jobId: 'job1', state: 'JOB_STATE_COMPLETED', blob: { $type: 'blob', ref: { $link: 'v' }, mimeType: 'video/mp4', size: 1 } } })],
    ['POST', /repo\.createRecord$/, () => ({ uri: `at://did:plc:demo/app.bsky.feed.post/${++n}`, cid: 'cid' })],
    ['GET', /actor\.getProfile$/, () => ({ followersCount: 21, postsCount: 4 })],
    ['GET', /feed\.getPosts$/, ({ url }) => ({ posts: url.searchParams.getAll('uris').map((uri) => ({ uri, likeCount: 2, repostCount: 0, replyCount: 1, quoteCount: 0 })) })],
    ['GET', /feed\.getPostThread$/, ({ url }) => ({ thread: { post: { uri: url.searchParams.get('uri'), cid: 'cid', record: {} }, replies: [{ post: { uri: 'at://did:plc:fan/app.bsky.feed.post/1', author: { handle: 'fan.bsky.social' }, record: { text: 'Nice one' } } }] } })],
  ];

  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = Buffer.concat(chunks);
    const url = new URL(req.url, 'http://fake');
    const target = url.pathname.slice(1);
    calls.push({ method: req.method, target, url, headers: req.headers, body });
    const route = routes.find(([method, pattern]) => method === req.method && pattern.test(target));
    if (!route) {
      res.writeHead(404, { 'Content-Type': 'application/json' });
      return res.end(JSON.stringify({ error: { message: `no stand-in for ${req.method} ${target}` } }));
    }
    const result = route[2]({ url, body: body.toString('utf8') });
    const full = typeof result.status === 'number';
    res.writeHead(full ? result.status : 200, { 'Content-Type': 'application/json', ...(full ? result.headers : {}) });
    res.end(JSON.stringify(full ? result.body ?? {} : result));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  return { url: `http://127.0.0.1:${server.address().port}`, calls, routes, close: () => new Promise((resolve) => server.close(resolve)) };
}

export const fakeKeys = () => Object.fromEntries(platforms.flatMap((p) => p.keys).map((key) => [key, 'pretend']));

export async function demoConfig() {
  const fake = await startFakePlatforms();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'brand-builder-demo-'));
  console.error('[brand-builder] DEMO MODE: pretend platforms, nothing real is posted.');
  return loadConfig({ PATH: process.env.PATH, BB_PORT: process.env.BB_PORT }, { dataDir, testApiBase: fake.url, env: fakeKeys() });
}
