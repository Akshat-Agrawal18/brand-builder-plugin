import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createApp, createContext } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { fakeKeys, startFakePlatforms } from '../src/demo.js';
import { createMcpServer } from '../src/mcp.js';
import { browser, csrfOf, jpeg, mp4, tmpDir } from './helpers.js';

const PUBLIC = 'https://brand.test';

async function start(extra = {}) {
  const fake = await startFakePlatforms();
  const config = loadConfig({}, { dataDir: tmpDir(), publicUrl: PUBLIC, testApiBase: fake.url, env: { ...fakeKeys(), ...extra } });
  const ctx = createContext(config);
  const server = createApp(ctx).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  const close = async () => { server.closeAllConnections(); server.close(); await fake.close(); };
  return { ctx, fake, base, config, close };
}

// What an AI app does when the person adds the connector.
async function signIn(env, web, platforms) {
  const reg = await web.go(`${env.base}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['http://localhost:9999/cb'], client_name: 'Test AI', token_endpoint_auth_method: 'none' }) });
  assert.equal(reg.status, 201);
  const client = await reg.json();
  const verifier = crypto.randomBytes(32).toString('base64url');
  const challenge = crypto.createHash('sha256').update(verifier).digest('base64url');
  const authorize = await web.follow(`${env.base}/authorize?${new URLSearchParams({ response_type: 'code', client_id: client.client_id, redirect_uri: 'http://localhost:9999/cb', code_challenge: challenge, code_challenge_method: 'S256', state: 'abc' })}`);
  assert.match(authorize.text, /Connect Instagram/);
  assert.doesNotMatch(authorize.text, />Done/);
  const flow = new URL(authorize.url).searchParams.get('flow');
  let page = authorize.text;
  for (const platform of platforms) {
    if (platform === 'bluesky' || platform === 'threads') {
      const fields = platform === 'bluesky' ? { handle: ' @Demo ', password: 'abcd-efgh-ijkl-mnop ' } : { token: 'th-long-secret' };
      const res = await web.post(`${env.base}/connect/${platform}`, { csrf: csrfOf(page), flow, ...fields });
      page = (await web.follow(`${env.base}${res.headers.get('location')}`)).text;
    } else {
      page = (await web.follow(`${env.base}/connect/${platform}/start?flow=${flow}`)).text;
    }
  }
  assert.match(page, />Done/);
  const done = await web.post(`${env.base}/connect/finish`, { csrf: csrfOf(page), flow });
  assert.equal(done.status, 303);
  const back = new URL(done.headers.get('location'));
  assert.equal(back.origin, 'http://localhost:9999');
  assert.equal(back.searchParams.get('state'), 'abc');
  const token = await fetch(`${env.base}/token`, { method: 'POST', body: new URLSearchParams({ grant_type: 'authorization_code', client_id: client.client_id, code: back.searchParams.get('code'), code_verifier: verifier, redirect_uri: 'http://localhost:9999/cb' }) });
  assert.equal(token.status, 200);
  return (await token.json()).access_token;
}

async function mcpClient(env, token) {
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(new StreamableHTTPClientTransport(new URL(`${env.base}/mcp`), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }));
  const call = async (name, args = {}) => {
    const res = await client.callTool({ name, arguments: args });
    if (res.isError) throw new Error(res.content[0].text);
    return JSON.parse(res.content[0].text);
  };
  return { client, call };
}

const approvalForm = (html, extra = {}) => {
  const fields = { csrf: csrfOf(html), ...extra };
  for (const [, name, value] of html.matchAll(/name="(p_[^"]+_seen)" value="([^"]+)"/g)) fields[name] = value;
  return fields;
};

test('connect once, queue a week, approve, publish, measure and reply on every connected platform', async (t) => {
  const env = await start();
  t.after(env.close);
  const web = browser(env.base, PUBLIC);

  const locked = await fetch(`${env.base}/mcp`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  assert.equal(locked.status, 401);
  assert.match(locked.headers.get('www-authenticate'), /resource_metadata="https:\/\/brand\.test/);

  const all = ['instagram', 'youtube', 'tiktok', 'facebook', 'threads', 'x', 'bluesky'];
  const token = await signIn(env, web, all);
  const { call, client } = await mcpClient(env, token);
  const tools = (await client.listTools()).tools.map((x) => x.name);
  assert.equal(tools.length, 15);
  assert.ok(!tools.some((name) => /approve|publish_now|follow|like/.test(name)), 'the AI must have no way to approve');

  const status = await call('get_status');
  assert.deepEqual(Object.keys(status.connected).sort(), [...all].sort());

  const settings = await web.follow(`${env.base}/settings`);
  const csrf = csrfOf(settings.text);
  const upload = async (bytes, name) => (await (await web.go(`${env.base}/upload?name=${name}`, { method: 'PUT', headers: { 'X-CSRF': csrf, 'Content-Type': 'application/octet-stream' }, body: bytes })).json()).media_id;
  const photo = await upload(jpeg(), 'me.jpg');
  const video = await upload(mp4(), 'clip.mp4');
  assert.ok(photo && video);
  const refused = await web.go(`${env.base}/upload?name=passwd.jpg`, { method: 'PUT', headers: { 'X-CSRF': csrf, 'Content-Type': 'application/octet-stream' }, body: 'root:x:0:0' });
  assert.equal(refused.status, 400);

  await call('save_brand_profile', { positioning: 'I help students ship useful software', pillars: [{ name: 'Build in public', description: 'what I made this week' }] });
  assert.match((await call('get_status')).brand_profile.positioning, /students/);

  const week = [
    { platforms: ['instagram'], text: 'A clip from the lab #buildinpublic', media_ids: [video] },
    { platforms: ['youtube'], text: 'How it works', media_ids: [video], options: { title: 'I built this' } },
    { platforms: ['tiktok', 'facebook'], text: 'Ten seconds of the demo', media_ids: [video] },
    { platforms: ['threads', 'linkedin'], text: 'Shipped it (finally) https://example.com #demo' },
    { platforms: ['x'], text: 'Shipped. https://example.com' },
    { platforms: ['bluesky'], text: 'Shipped https://example.com #demo', media_ids: [video] },
  ];
  const queued = await call('queue_posts', { posts: week });
  assert.deepEqual(queued.rejected, []);
  assert.equal(queued.waiting_for_approval, 7);
  assert.equal(queued.for_them_to_post, 1, 'LinkedIn is theirs to post');
  assert.equal(queued.approve_at, `${PUBLIC}/approve`);

  const published = () => env.fake.calls.filter((c) => /media_publish|threads_publish|upload\/session|video\/init|222\/video_reels|2\/tweets$|createRecord/.test(c.target) && c.method !== 'GET').length;
  await env.ctx.posts.publishDue();
  assert.equal(published(), 0, 'nothing goes out before approval');

  const again = await call('queue_posts', { posts: [week[4]] });
  assert.match(again.rejected[0].problems.join(), /already queued/);

  const approve = await web.follow(`${env.base}/approve`);
  assert.match(approve.text, /Waiting for your OK \(7\)/);
  assert.match(approve.text, /For you to post \(1\)/);
  assert.match(approve.text, /made for kids/);
  const forged = await web.post(`${env.base}/approve`, approvalForm(approve.text, { csrf: 'wrong' }));
  assert.equal(forged.status, 403);
  const foreign = await web.post(`${env.base}/approve`, approvalForm(approve.text), { Origin: 'https://evil.example' });
  assert.equal(foreign.status, 403);
  const youtubeKids = Object.keys(approvalForm(approve.text)).length && approve.text.match(/name="(p_[^"]+_madeForKids)"/)[1];
  await web.post(`${env.base}/approve`, approvalForm(approve.text, { [youtubeKids]: 'no' }));
  await env.ctx.posts.publishDue();

  const done = (await call('list_posts', { limit: 100 })).posts;
  const byHand = done.find((p) => p.platform === 'linkedin');
  assert.equal(byHand.status, 'ready');
  await web.post(`${env.base}/posted`, { csrf, post: byHand.id });
  const bad = done.filter((p) => !['published', 'in_tiktok_inbox', 'ready'].includes(p.status));
  assert.deepEqual(bad.map((p) => `${p.platform}: ${p.status} ${p.error}`), []);
  assert.equal(done.find((p) => p.platform === 'tiktok').status, 'in_tiktok_inbox');
  assert.ok(!env.fake.calls.some((c) => c.target.includes('linkedin')), 'nothing is sent to LinkedIn');
  assert.ok(env.fake.calls.some((c) => c.target.startsWith('rupload.facebook.com')), 'upright short video goes out as a Reel');

  const stats = await call('get_analytics');
  assert.equal(stats.instagram.account.followers, 1200);
  assert.equal(stats.youtube.posts[0].results.views, 55);
  assert.match(stats.linkedin.unavailable, /does not share/);
  for (const id of ['facebook', 'threads', 'tiktok', 'x', 'bluesky']) assert.ok(!stats[id].error, `${id}: ${stats[id].error}`);
  // X bills for every read, so it is read only when asked for by name.
  assert.match(stats.x.skipped, /costs money/);
  assert.ok(!env.fake.calls.some((c) => c.target === 'api.x.com/2/tweets' && c.method === 'GET'));
  const asked = await call('get_analytics', { platforms: ['x'] });
  assert.ok(!asked.x.error && !asked.x.skipped);
  assert.match((await web.follow(`${env.base}/settings`)).text, /Posts on X cost money/);

  for (const id of ['instagram', 'youtube', 'facebook', 'threads', 'bluesky']) {
    const post = done.find((p) => p.platform === id);
    const comments = await call('get_comments', { post_id: post.id });
    assert.ok(comments.written_by_other_people[0].text, id);
    const reply = await call('queue_posts', { posts: [{ platforms: [id], text: `Thank you, from ${id}`, reply_to: comments.written_by_other_people[0].id }] });
    assert.equal(reply.waiting_for_approval, 1, JSON.stringify(reply.rejected));
  }

  // Autopilot is switched on by the person; replies still wait for them.
  await web.post(`${env.base}/settings`, { csrf, autopilot: 'on' });
  const auto = await call('queue_posts', { posts: [{ platforms: ['threads'], text: 'On autopilot' }, { platforms: ['threads'], text: 'A reply', reply_to: 'thc1' }] });
  assert.equal(auto.scheduled_by_autopilot, 1);
  assert.equal(auto.waiting_for_approval, 1);
  const editable = auto.queued.find((p) => p.status === 'scheduled');
  const edited = await call('edit_post', { post_id: editable.id, text: 'Changed after approval' });
  assert.equal(edited.status, 'needs_approval', 'an edit always needs a new OK');

  const later = await call('queue_posts', { posts: [{ platforms: ['threads'], text: 'Held back' }] });
  await call('pause_publishing');
  const before = published();
  await env.ctx.posts.publishDue();
  assert.equal(published(), before);
  assert.equal(later.scheduled_by_autopilot, 1);

  const disk = fs.readFileSync(path.join(env.config.dataDir, 'db.json'), 'utf8');
  assert.doesNotMatch(disk, /access-secret|refresh-secret|long-secret|page-secret|abcd-efgh/, 'platform tokens are encrypted on disk');
  assert.ok(!disk.includes(token), 'app tokens are stored hashed');

  await client.close();
  const gone = await web.post(`${env.base}/delete-account`, { csrf, sure: 'on' });
  assert.equal(gone.status, 200);
  assert.equal(Object.keys(env.ctx.store.read().users).length, 0);
  assert.equal(fs.readdirSync(path.join(env.config.dataDir, 'media')).length, 0);
  await assert.rejects(() => env.ctx.provider.verifyAccessToken(token));
});

test('a sign-in cannot be finished in someone else’s browser', async (t) => {
  const env = await start();
  t.after(env.close);
  const attacker = browser(env.base, PUBLIC);
  const victim = browser(env.base, PUBLIC);
  await attacker.follow(`${env.base}/connect`);
  await victim.follow(`${env.base}/connect`);
  const begin = await attacker.go(`${env.base}/connect/youtube/start`);
  const platform = await fetch(begin.headers.get('location'), { redirect: 'manual' });
  const callback = platform.headers.get('location');
  const stolen = await victim.follow(callback);
  assert.match(stolen.text, /expired/);
  assert.equal(Object.keys(env.ctx.store.read().identities).length, 0);
});

test('sign-ins may only return to known AI apps', async (t) => {
  const env = await start();
  t.after(env.close);
  const res = await fetch(`${env.base}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ redirect_uris: ['https://evil.example/cb'] }) });
  assert.equal(res.status, 400);
});

test('once TikTok has audited the app, the person picks the audience and nothing is preselected', async (t) => {
  const env = await start({ TIKTOK_AUDITED: '1' });
  t.after(env.close);
  const web = browser(env.base, PUBLIC);
  const token = await signIn(env, web, ['tiktok']);
  const { call, client } = await mcpClient(env, token);
  const video = env.ctx.media.add(Object.keys(env.ctx.store.read().users)[0], mp4(), 'a.mp4').id;
  await web.post(`${env.base}/settings`, { csrf: csrfOf((await web.follow(`${env.base}/settings`)).text), autopilot: 'on' });
  const queued = await call('queue_posts', { posts: [{ platforms: ['tiktok'], text: 'Demo', media_ids: [video], options: { privacy: 'public' } }] });
  assert.equal(queued.waiting_for_approval, 1, 'autopilot cannot choose for TikTok');
  let page = (await web.follow(`${env.base}/approve`)).text;
  assert.match(page, /Music Usage Confirmation/);
  assert.match(page, /<option value="">Choose/);
  assert.doesNotMatch(page, /_allowComment" checked/);
  const privacy = page.match(/name="(p_[^"]+_privacy)"/)[1];
  await web.post(`${env.base}/approve`, approvalForm(page));
  assert.equal((await call('list_posts')).posts[0].status, 'needs_approval');
  page = (await web.follow(`${env.base}/approve`)).text;
  await web.post(`${env.base}/approve`, approvalForm(page, { [privacy]: 'PUBLIC_TO_EVERYONE' }));
  await env.ctx.posts.publishDue();
  assert.equal((await call('list_posts')).posts[0].status, 'published');
  const init = env.fake.calls.find((c) => c.target.endsWith('publish/video/init/'));
  assert.equal(JSON.parse(init.body).post_info.privacy_level, 'PUBLIC_TO_EVERYONE');
  await client.close();
});

test('a missed time is not posted late, and a failed post is not retried by itself', async (t) => {
  const env = await start();
  t.after(env.close);
  const web = browser(env.base, PUBLIC);
  await signIn(env, web, ['threads']);
  const userId = Object.keys(env.ctx.store.read().users)[0];
  const { posts, store } = env.ctx;
  const approveAll = () => posts.approve(userId, Object.fromEntries(Object.values(store.read().posts).map((p) => [p.id, { seen: p.approvedHash || hash(p), options: {} }])));
  const { contentHash: hash } = await import('../src/posts.js');
  posts.queue(userId, [{ platforms: ['threads'], text: 'Old news', publish_at: new Date(Date.now() + 1000).toISOString() }]);
  approveAll();
  store.update((db) => { for (const p of Object.values(db.posts)) { p.publishAt = Date.now() - 7 * 3600_000; p.approvedHash = hash(p); } });
  await posts.publishDue();
  assert.equal(posts.list(userId)[0].status, 'missed');

  env.fake.routes.unshift(['POST', /threads_publish$/, () => ({ status: 500, body: { error: { message: 'boom' } } })]);
  posts.queue(userId, [{ platforms: ['threads'], text: 'Will fail' }]);
  posts.approve(userId, Object.fromEntries(Object.values(store.read().posts).filter((p) => p.status === 'needs_approval').map((p) => [p.id, { seen: hash(p), options: {} }])));
  await posts.publishDue();
  await posts.publishDue();
  assert.equal(env.fake.calls.filter((c) => c.target.endsWith('threads_publish')).length, 1);
  assert.match(posts.list(userId).find((p) => p.text === 'Will fail').error, /boom/);
});

test('coming back on a new device finds the same account, and autopilot keeps the YouTube kids answer', async (t) => {
  const env = await start();
  t.after(env.close);
  const first = browser(env.base, PUBLIC);
  await signIn(env, first, ['youtube']);
  const [userId] = Object.keys(env.ctx.store.read().users);
  env.ctx.store.update((db) => { db.users[userId].profile = { positioning: 'kept' }; db.users[userId].settings = { autopilot: true, paused: false, madeForKids: true }; });

  // Threads first makes an empty account; YouTube then leads back to the old one.
  const second = browser(env.base, PUBLIC);
  await signIn(env, second, ['threads', 'youtube', 'threads']);
  const users = env.ctx.store.read().users;
  assert.deepEqual(Object.keys(users), [userId]);
  assert.deepEqual(Object.keys(users[userId].accounts).sort(), ['threads', 'youtube']);

  const video = env.ctx.media.add(userId, mp4(), 'k.mp4').id;
  const { queued } = env.ctx.posts.queue(userId, [{ platforms: ['youtube'], text: 'for kids', media_ids: [video], options: { title: 'Kids' } }]);
  assert.equal(queued[0].status, 'scheduled');
  await env.ctx.posts.publishDue();
  const upload = env.fake.calls.find((c) => c.target === 'www.googleapis.com/upload/youtube/v3/videos');
  assert.equal(JSON.parse(upload.body).status.selfDeclaredMadeForKids, true);
});

test('two people managing one Facebook Page stay separate', async (t) => {
  const env = await start();
  t.after(env.close);
  let person = 'first-admin';
  env.fake.routes.unshift(['GET', /^graph\.facebook\.com\/[^/]+\/me$/, () => ({ id: person })]);
  await signIn(env, browser(env.base, PUBLIC), ['facebook']);
  person = 'second-admin';
  await signIn(env, browser(env.base, PUBLIC), ['facebook']);
  assert.equal(Object.keys(env.ctx.store.read().users).length, 2);
});

test('Reddit needs no sign-in: the post waits for the person, who presses Post on Reddit', async (t) => {
  const env = await start();
  t.after(env.close);
  const web = browser(env.base, PUBLIC);
  const token = await signIn(env, web, ['bluesky']);
  const { call, client } = await mcpClient(env, token);
  const post = (subreddit, title, extra = {}) => ({ platforms: ['reddit'], text: `Body for ${title} & "quotes"`, options: { subreddit, title, ...extra } });

  const status = await call('get_status');
  assert.ok(!(status.not_connected || []).includes('reddit'), 'there is nothing to connect');

  const queued = await call('queue_posts', { posts: [post('r/webdev', 'What I built & learned')] });
  assert.deepEqual(queued.rejected, []);
  assert.equal(queued.for_them_to_post, 1);
  assert.equal(queued.waiting_for_approval, 0);
  assert.equal(queued.scheduled_by_autopilot, 0);
  assert.equal(queued.approve_at, `${PUBLIC}/approve`);
  const [mine] = queued.queued;
  assert.equal(mine.status, 'ready');

  const rejected = async (item) => (await call('queue_posts', { posts: [item] })).rejected[0].problems.join(' ');
  assert.match(await rejected(post('SideProject', 'what i built & learned')), /community/, 'no copies across communities');
  assert.match(await rejected({ platforms: ['reddit'], text: 'x', options: { subreddit: 'webdev' } }), /title/);
  assert.match(await rejected({ platforms: ['reddit'], options: { title: 'No home' } }), /subreddit/);
  assert.match(await rejected(post('one,two', 'Two at once')), /one community/);

  const link = await call('queue_posts', { posts: [{ platforms: ['reddit'], options: { subreddit: 'SideProject', title: 'My tool', link: 'https://example.com/a?b=1' } }] });
  assert.deepEqual(link.rejected, []);
  assert.match(await rejected(post('javascript', 'A third today')), /already 2 posts/);

  const before = env.fake.calls.length;
  await env.ctx.posts.publishDue();
  assert.equal(env.fake.calls.length, before, 'the server never sends anything to Reddit');

  const page = (await web.follow(`${env.base}/approve`)).text;
  assert.match(page, /For you to post \(2\)/);
  assert.doesNotMatch(page, /Nothing is waiting/);
  const [first, second] = [...page.matchAll(/class="big open" href="([^"]+)"/g)].map((m) => new URL(m[1].replaceAll('&amp;', '&')));
  assert.equal(first.origin + first.pathname, 'https://www.reddit.com/r/webdev/submit');
  assert.equal(first.searchParams.get('type'), 'TEXT');
  assert.equal(first.searchParams.get('title'), 'What I built & learned');
  assert.equal(first.searchParams.get('text'), 'Body for What I built & learned & "quotes"');
  assert.equal(second.searchParams.get('type'), 'LINK');
  assert.equal(second.searchParams.get('url'), 'https://example.com/a?b=1');
  assert.match(page, /data-copy="Body for What I built &amp; learned &amp; &quot;quotes&quot;"/);

  const csrf = csrfOf(page);
  assert.equal((await web.post(`${env.base}/posted`, { csrf: 'wrong', post: mine.id })).status, 403);
  const marked = await web.post(`${env.base}/posted`, { csrf, post: mine.id });
  assert.equal(marked.headers.get('location'), '/approve?posted=1');
  await web.post(`${env.base}/cancel`, { csrf, post: link.queued[0].id });
  const after = (await call('list_posts')).posts;
  assert.deepEqual(after.map((p) => p.status).sort(), ['cancelled', 'published']);
  assert.match((await web.follow(`${env.base}/approve?posted=1`)).text, /Marked as posted[\s\S]*Nothing is waiting/);

  const stats = await call('get_analytics', { platforms: ['reddit'] });
  assert.match(stats.reddit.unavailable, /does not share/);
  await assert.rejects(() => call('get_comments', { post_id: mine.id }), /cannot be read/);
  await client.close();
});

test('a long Reddit text is left out of the link and an edit keeps it waiting', async (t) => {
  const env = await start();
  t.after(env.close);
  const web = browser(env.base, PUBLIC);
  const token = await signIn(env, web, ['bluesky']);
  const { call, client } = await mcpClient(env, token);
  const queued = await call('queue_posts', { posts: [{ platforms: ['reddit'], text: 'long '.repeat(3000), options: { subreddit: 'test', title: 'Long one' } }] });
  let page = (await web.follow(`${env.base}/approve`)).text;
  const href = page.match(/class="big open" href="([^"]+)"/)[1];
  assert.ok(href.length < 6000 && !href.includes('text='), href.slice(0, 200));
  const edited = await call('edit_post', { post_id: queued.queued[0].id, text: 'Short now', options: { subreddit: '/r/webdev/' } });
  assert.equal(edited.status, 'ready');
  page = (await web.follow(`${env.base}/approve`)).text;
  assert.match(page, /r\/webdev\/submit\?type=TEXT&amp;title=Long%20one&amp;selftext=true&amp;text=Short%20now/);
  await client.close();
});

test('on your own computer every free platform connects with no server online; paid ones stay folded away', async (t) => {
  const fake = await startFakePlatforms();
  const config = loadConfig({}, { dataDir: tmpDir(), publicUrl: 'http://localhost:8787', testApiBase: fake.url, env: fakeKeys() });
  const ctx = createContext(config);
  const server = createApp(ctx).listen(0, '127.0.0.1');
  await new Promise((resolve) => server.once('listening', resolve));
  t.after(async () => { server.closeAllConnections(); server.close(); await fake.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;

  const [near, far] = InMemoryTransport.createLinkedPair();
  await createMcpServer(ctx, 'local', { local: true }).connect(far);
  const client = new Client({ name: 'test', version: '1' });
  await client.connect(near);
  const status = JSON.parse((await client.callTool({ name: 'get_status', arguments: {} })).content[0].text);
  assert.deepEqual(status.not_connected.sort(), ['bluesky', 'facebook', 'instagram', 'threads', 'tiktok', 'youtube']);
  assert.deepEqual(status.always_by_hand.sort(), ['linkedin', 'reddit']);
  assert.match(status.paid.x, /\$0\.015/);
  const queued = JSON.parse((await client.callTool({ name: 'queue_posts', arguments: { posts: [{ platforms: ['linkedin', 'threads'], text: 'No accounts yet' }] } })).content[0].text);
  assert.equal(queued.for_them_to_post, 2);
  assert.equal(queued.post_files.length, 2);
  assert.ok(queued.post_files.every((file) => fs.existsSync(file)));
  await client.close();

  const page = (await browser(base, config.publicUrl).follow(`${base}/connect?k=${ctx.sessions.localKey()}`)).text;
  const [free, paid] = page.split('<details class="more">');
  for (const name of ['Bluesky', 'Instagram', 'Threads', 'TikTok', 'YouTube', 'Facebook Page']) assert.match(free, new RegExp(`Connect ${name}`));
  assert.doesNotMatch(page, /Connect LinkedIn/);
  assert.doesNotMatch(free, /Connect X/);
  assert.match(paid, /Connect X \(Twitter\)/);
  assert.match(paid, /usually cost money/);
  assert.match(paid, /\$0\.015 a post/);
});
