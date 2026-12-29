import test from 'node:test';
import assert from 'node:assert/strict';
import { inspect } from '../src/media.js';
import { isPrivateAddress, downloadPublic } from '../src/net.js';
import { facets } from '../src/platforms/bluesky.js';
import { littleText } from '../src/platforms/linkedin.js';
import { chunkPlan } from '../src/platforms/tiktok.js';
import { validate, xLength } from '../src/rules.js';
import { scrub } from '../src/platforms/http.js';
import { jpeg, mp4 } from './helpers.js';

test('media is recognised by its contents', () => {
  assert.deepEqual(inspect(jpeg()), { kind: 'image', mime: 'image/jpeg', ext: 'jpg', width: 1080, height: 1080 });
  const video = inspect(mp4({ seconds: 12 }));
  assert.equal(video.duration, 12);
  assert.equal(video.height, 1920);
  assert.equal(inspect(Buffer.from('SECRET=123')), null);
});

test('private network addresses are refused', async () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '192.168.0.4', '169.254.169.254', '::1', 'fd00::1', '::ffff:127.0.0.1']) assert.ok(isPrivateAddress(ip), ip);
  for (const ip of ['8.8.8.8', '2606:4700::1111']) assert.ok(!isPrivateAddress(ip), ip);
  await assert.rejects(downloadPublic('https://127.0.0.1/x.jpg', 100), /private/);
  await assert.rejects(downloadPublic('http://example.com/x.jpg', 100), /https/);
});

test('platform text rules', () => {
  assert.equal(xLength('ab https://example.com/a/very/long/path'), 26);
  assert.equal(xLength('日本'), 4);
  assert.equal(littleText('a (b) #tag # alone'), 'a \\(b\\) #tag \\# alone');
  assert.match(validate({ platform: 'x', text: 'a'.repeat(281) }, []).join(), /280/);
  assert.match(validate({ platform: 'instagram', text: 'hi' }, []).join(), /photo or video/);
  const [link, tag] = facets('é https://a.co #go');
  assert.deepEqual(link.index, { byteStart: 3, byteEnd: 15 });
  assert.equal(tag.features[0].tag, 'go');
});

test('TikTok upload pieces follow its size rule', () => {
  const MB = 1024 * 1024;
  assert.deepEqual(chunkPlan(10 * MB), { chunk_size: 10 * MB, total_chunk_count: 1 });
  assert.deepEqual(chunkPlan(100 * MB), { chunk_size: 32 * MB, total_chunk_count: 3 });
});

test('tokens never reach error messages', () => {
  assert.doesNotMatch(scrub('bad access_token=EAAB1234567890abcdef'), /EAAB1234/);
});
