import test from 'node:test';
import assert from 'node:assert/strict';
import { accountService } from '../src/accounts.js';
import { loadConfig } from '../src/config.js';
import { fakeKeys, startFakePlatforms } from '../src/demo.js';
import { score, shape } from '../src/insights.js';
import { mediaService } from '../src/media.js';
import { jpegInfo, jpegsToPdf } from '../src/pdf.js';
import { platformById } from '../src/platforms/index.js';
import { contentHash, postService } from '../src/posts.js';
import { advise, validate } from '../src/rules.js';
import { openStore } from '../src/store.js';
import { jpeg, mp4, tmpDir } from './helpers.js';

// Trial reels, collaborators, the AI label, LinkedIn documents and results, against stand-in platforms.
// Needs no installed library, so it runs even before npm install.
async function start() {
  const fake = await startFakePlatforms();
  const config = loadConfig({}, { dataDir: tmpDir(), publicUrl: 'https://brand.test', testApiBase: fake.url, env: fakeKeys() });
  const ctx = { config, store: openStore(config) };
  ctx.media = mediaService(config, ctx.store);
  ctx.accounts = accountService(ctx);
  ctx.posts = postService(ctx);
  for (const id of ['instagram', 'linkedin']) ctx.accounts.link('local', id, { account: { id: '111', name: id }, tokens: { access: `${id}-access` } });
  const add = (bytes, name) => ctx.media.add('local', bytes, name).id;
  return { ctx, fake, add, close: fake.close };
}

const form = (call) => Object.fromEntries(new URLSearchParams(call.body.toString('utf8')));

// What the approval page does when they press Approve, then the publisher's turn.
async function approveAndPublish(ctx) {
  const waiting = ctx.posts.list('local').filter((p) => p.status === 'needs_approval');
  ctx.posts.approve('local', Object.fromEntries(waiting.map((p) => [p.id, { seen: contentHash(p), options: {} }])));
  await ctx.posts.publishDue();
  const all = ctx.posts.list('local');
  assert.deepEqual(all.filter((p) => p.status === 'failed').map((p) => p.error), []);
  return all;
}

test('a trial reel, an AI-labelled carousel with a collaborator, and a LinkedIn document', async (t) => {
  const env = await start();
  t.after(env.close);
  const { ctx, fake, add } = env;
  const video = add(mp4(), 'clip.mp4');
  const pages = [add(jpeg(), 'a.jpg'), add(jpeg(), 'b.jpg'), add(jpeg(), 'c.jpg')];

  const { queued, rejected } = ctx.posts.queue('local', [
    { platforms: ['instagram'], text: 'A bold opening', media_ids: [video], options: { format: 'trial_auto' }, test: 'question opening, expect fewer skips' },
    { platforms: ['instagram'], text: 'Carousel', media_ids: pages, options: { syntheticMedia: true, collaborators: ['@sam.codes', 'sam.codes'] } },
    { platforms: ['linkedin'], text: 'Eight steps', media_ids: pages, options: { format: 'document', title: 'The checklist' } },
  ]);
  assert.deepEqual(rejected, []);
  assert.equal(queued.length, 3);
  assert.deepEqual(queued[1].options.collaborators, ['sam.codes']);
  await approveAndPublish(ctx);

  const containers = fake.calls.filter((c) => c.target.endsWith('/111/media')).map(form);
  const trial = containers.find((f) => f.trial_params);
  assert.equal(trial.media_type, 'REELS');
  assert.deepEqual(JSON.parse(trial.trial_params), { graduation_strategy: 'SS_PERFORMANCE' });
  const carousel = containers.find((f) => f.media_type === 'CAROUSEL');
  assert.equal(carousel.is_ai_generated, 'true');
  assert.deepEqual(JSON.parse(carousel.collaborators), ['sam.codes']);
  assert.ok(containers.filter((f) => f.is_carousel_item).every((f) => !f.is_ai_generated && !f.collaborators), 'never on the pages');

  const upload = fake.calls.find((c) => c.target === 'www.linkedin.com/dms-uploads/document');
  assert.equal(upload.body.toString('latin1', 0, 8), '%PDF-1.4');
  const post = JSON.parse(fake.calls.find((c) => c.target === 'api.linkedin.com/rest/posts').body);
  assert.deepEqual(post.content, { media: { id: 'urn:li:document:1', title: 'The checklist' } });
});

test('the new limits are explained before anything is queued', () => {
  const image = { kind: 'image', mime: 'image/jpeg', size: 10 };
  const video = { kind: 'video', mime: 'video/mp4', size: 10, duration: 200 };
  const problems = (post, media) => validate({ options: {}, text: 'x', ...post }, media).join(' ');
  assert.match(problems({ platform: 'instagram', text: '#a #b #c #d #e #f' }, [image]), /5 hashtags/);
  assert.equal(problems({ platform: 'instagram', text: '#a #b #c #d #e' }, [image]), '');
  assert.match(problems({ platform: 'instagram', options: { format: 'trial' } }, [image]), /single video/);
  assert.match(problems({ platform: 'instagram', options: { format: 'trial', collaborators: ['sam'] } }, [video]), /cannot have collaborators/);
  assert.match(problems({ platform: 'instagram', options: { collaborators: ['a b'] } }, [image]), /username/);
  assert.match(problems({ platform: 'linkedin', options: { format: 'document' } }, [image]), /2 or more.*title/);
  assert.match(advise({ platform: 'linkedin', text: `${'long '.repeat(40)}https://x.test` }, []).join(' '), /140 characters.*link/);
  assert.match(advise({ platform: 'instagram', text: 'x', options: {} }, [video]).join(' '), /3 minutes/);
  assert.deepEqual(advise({ platform: 'linkedin', text: 'Short line', options: {} }, []), []);
});

test('results are compared with their own usual, and numbers they read off the app can be saved', async (t) => {
  const env = await start();
  t.after(env.close);
  const { ctx } = env;
  const now = Date.now();
  const old = (days, views) => ({ id: `p${days}`, at: now - days * 86400_000, kind: 'video', results: { views, reach: views, shares: views / 100 } });
  const scored = score([old(1, 9000), old(10, 100), old(11, 200), old(12, 300), old(13, 400), old(14, 900)], 'instagram', now);
  assert.equal(scored.p1.too_early, true);
  assert.equal(scored.p1.times_usual, undefined);
  assert.equal(scored.p14.times_usual, 3);
  assert.equal(scored.p14.shares_pct, 1);
  assert.equal(score([old(5, 100)], 'linkedin', now).p5.too_early, true);
  assert.equal(shape([]), 'text');
  assert.equal(shape([{ kind: 'image' }, { kind: 'image' }]), 'carousel');

  const [post] = ctx.posts.queue('local', [{ platforms: ['linkedin'], text: 'Hello' }]).queued;
  assert.throws(() => ctx.posts.logResults('local', post.id, { impressions: 5 }), /published/);
  await approveAndPublish(ctx);
  assert.deepEqual(ctx.posts.logResults('local', post.id, { impressions: 500, saves: 4 }).results, { impressions: 500, saves: 4 });
  assert.throws(() => ctx.posts.logResults('someone-else', post.id, {}), /No such post/);

  const [reel] = ctx.posts.queue('local', [{ platforms: ['instagram'], text: 'Reel', media_ids: [env.add(mp4(), 'r.mp4')] }]).queued;
  const published = (await approveAndPublish(ctx)).find((p) => p.id === reel.id);
  const { account, tokens } = await ctx.accounts.tokensFor('local', 'instagram');
  const metrics = await platformById.instagram.metrics(ctx, account, tokens, [{ ...published, kind: 'video' }]);
  assert.equal(metrics.posts[reel.id].watch_seconds, 7.4);
  assert.equal(metrics.posts[reel.id].skip_pct, 48);
});

test('pictures become a readable PDF, the right way up', () => {
  const pdf = jpegsToPdf([jpeg(), jpeg()]).toString('latin1');
  assert.match(pdf, /\/Count 2 /);
  assert.equal(pdf.match(/\/DCTDecode/g).length, 2);
  // Every table entry points at the object it names.
  const table = Number(pdf.match(/startxref\n(\d+)/)[1]);
  const offsets = [...pdf.slice(table).matchAll(/(\d{10}) 00000 n/g)].map((m) => Number(m[1]));
  offsets.forEach((offset, i) => assert.ok(pdf.startsWith(`${i + 1} 0 obj`, offset), `object ${i + 1}`));
  assert.deepEqual(jpegInfo(jpeg()), { bits: 8, height: 1080, width: 1080, channels: 3, orientation: 1 });
  assert.throws(() => jpegsToPdf([Buffer.from('not a picture')]), /JPEG/);
});
