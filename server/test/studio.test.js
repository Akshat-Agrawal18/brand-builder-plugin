import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { createContext } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { createMcpServer } from '../src/mcp.js';
import { inspect } from '../src/media.js';
import { validate } from '../src/rules.js';
import { fit } from '../src/studio/type.js';
import { contrast, flood, palette, THEMES } from '../src/studio/themes.js';
import { captionChunks, compose } from '../src/studio/design.js';
import { makeEffects } from '../src/studio/music.js';
import { shownText, spokenText } from '../src/studio/voice.js';
import { playbook, speakingParts, wordsFromLines } from '../src/studio/render.js';
import { tmpDir } from './helpers.js';

const hasFfmpeg = (() => { try { execFileSync('ffmpeg', ['-version'], { stdio: 'ignore' }); return true; } catch { return false; } })();
const ff = (...args) => execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
const probe = (file) => JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file]));

test('headlines never leave a word alone on a line, and too much text is refused', () => {
  const block = fit('Make one frame *quieter* than the last one', { face: 'serif', emFace: 'serifItalic', max: 190, min: 70, width: 880, pairs: true });
  assert.ok(block.lines.every((line) => line.words.length > 1));
  assert.ok(block.lines.every((line) => line.width <= 881));
  assert.throws(() => fit('word '.repeat(200), { face: 'serif', max: 190, min: 70, width: 880, lines: 4 }), /too long/);
});

test('every theme is readable, and unreadable brand colours are corrected', () => {
  for (const name of Object.keys(THEMES)) {
    const theme = palette(name);
    assert.ok(contrast(theme.ink, theme.background) >= 7, name);
    assert.ok(contrast(theme.accent, theme.background) >= 3, name);
    assert.deepEqual(theme.notes, []);
    const full = flood(theme);
    assert.ok(contrast(full.ink, full.background) >= 4.5, `${name} flood`);
  }
  const fixed = palette('paper', { text: '#eeeeee', accent: '#f4f0e8' });
  assert.ok(contrast(fixed.ink, fixed.background) >= 4.5);
  assert.ok(contrast(fixed.accent, fixed.background) >= 2.6);
  assert.equal(fixed.notes.length, 2);
});

test('layouts keep type inside the frame in every shape', () => {
  const theme = palette('paper');
  const specs = [
    { layout: 'cover', kicker: 'Notes', headline: 'Your idea is good. Your *layout* is hiding it.', body: 'Five habits that help.' },
    { layout: 'number', number: '3x', headline: 'as much room around the words' },
    { layout: 'list', headline: 'Then *cut*', items: ['The second accent colour', 'The third font', 'Words that only decorate', 'Borders'] },
    { layout: 'quote', headline: 'Space is where the eye rests.', attribution: 'A note' },
    { layout: 'end', headline: 'Save it for your *next* post.', body: 'New notes weekly.' },
    { layout: 'chat', headline: 'Just *ask*', items: ['Make me a reel', 'Here it is. Check it first.'], say: 'Just ask.' },
    { layout: 'terminal', headline: 'One *command*', items: ['$ make a reel about my app', 'Saved reel.mp4'] },
  ];
  for (const [width, height] of [[1080, 1920], [1080, 1350], [1080, 1080], [1920, 1080]]) {
    for (const spec of specs) {
      const scene = compose(spec, theme, { width, height }, { handle: '@someone' });
      for (const element of scene.elements) {
        if (element.rect) assert.ok(element.rect.y >= 0 && element.rect.y <= height, `${spec.layout} ${width}x${height}`);
        if (element.clip) assert.ok(element.clip.y + element.clip.h <= height, `${spec.layout} ${width}x${height}`);
      }
    }
  }
  assert.throws(() => compose({ layout: 'photo', headline: 'x' }, theme, { width: 1080, height: 1350 }), /needs a photo/);
});

test('drawn screens time their own sounds, and captions keep a strip of their own', () => {
  const theme = palette('ink');
  const size = { width: 1080, height: 1920 };
  const chat = compose({ layout: 'chat', items: ['Hi', 'Hello', 'Bye'], say: 'Three messages.' }, theme, size);
  assert.deepEqual(chat.sounds.map((s) => s.kind), ['pop', 'pop', 'pop']);
  assert.ok(chat.settled > chat.sounds.at(-1).at);
  for (const { rect } of chat.elements) if (rect) assert.ok(rect.y + rect.h < size.height * 0.69);
  const terminal = compose({ layout: 'terminal', items: ['$ make it', 'Done'] }, theme, size);
  assert.ok(terminal.sounds.length > 2 && terminal.sounds.every((s) => s.kind === 'key'));
  const figure = compose({ layout: 'number', number: '1,200+', headline: 'readers' }, theme, size);
  const counting = figure.elements.find((e) => e.live);
  assert.notEqual(counting.live(0.6).paths[0].d, counting.paths[0].d);
  assert.deepEqual(counting.live(60), {});
  const wav = makeEffects([{ kind: 'pop', at: 0.5 }, { kind: 'whoosh', at: -0.1 }, { kind: 'ding', at: 0.9 }], 1);
  assert.equal(wav.length, 44 + 44100 * 2);
});

test('a screenshot scene keeps its window in the frame and marks the spot; old is crossed out for new', () => {
  const theme = palette('ink');
  const size = { width: 1080, height: 1920 };
  const shot = { media: 'image', source: { width: 1240, height: 820 } };
  const scene = compose({ layout: 'screen', headline: 'Pick *one*', area: [0.2, 0.2, 0.6, 0.7], tap: [0.6, 0.7] }, theme, size, shot);
  const { x, y, w, h } = scene.window;
  assert.ok(x >= 0 && y > 0 && x + w <= size.width && y + h <= size.height);
  assert.deepEqual(scene.sounds.map((s) => s.kind), ['tap']);
  const mark = scene.elements.find((e) => e.live);
  assert.equal(mark.live(0).paths.length, 0);
  assert.ok(mark.live(scene.settled).paths.length >= 2);
  assert.throws(() => compose({ layout: 'screen', tap: [0.05, 0.05], area: [0.5, 0.5, 0.5, 0.5] }, theme, size, shot), /inside area/);
  assert.throws(() => compose({ layout: 'screen' }, theme, size), /needs a photo/);
  const swap = compose({ layout: 'swap', headline: 'Now', items: ['$20 a month', 'Free app'] }, theme, size);
  assert.deepEqual(swap.sounds.map((s) => s.kind), ['whoosh', 'hit']);
  assert.throws(() => compose({ layout: 'swap', items: ['one'] }, theme, size), /two items/);
  assert.equal(playbook({ format: 'vertical', scenes: [{ layout: 'cover', headline: 'Short stake' }] }, 20).length, 0);
  assert.equal(playbook({ format: 'vertical', scenes: [{}, { layout: 'end', headline: 'Bye' }] }, 90).length, 3);
});

test('a punch frame is one giant word on a dark stage, with their cut-out lit from behind', () => {
  const size = { width: 1080, height: 1920 };
  const scene = compose({ layout: 'punch', headline: 'Zero *budget*', flash: true, say: 'No money.' }, palette('paper'), size, { media: 'image', source: { width: 600, height: 700 } });
  assert.equal(scene.background, '#0A0A0C');
  assert.ok(scene.figure.y + scene.figure.h < size.height * 0.69);
  assert.deepEqual(scene.sounds.map((s) => s.kind), ['hit']);
  const flash = scene.elements.find((e) => e.live);
  assert.ok(flash.live(0).rect.opacity > 0.9);
  assert.equal(flash.live(1).rect, null);
  assert.equal(shownText('[Akshat|Uck-shut] *here*'), 'Akshat *here*');
  assert.equal(spokenText('[Akshat|Uck-shut] *here*'), 'Uck-shut here');
});

test('pauses, caption timing and sound files', () => {
  const log = 'silence_start: 0\nsilence_end: 1\nsilence_start: 3\nsilence_end: 5\n';
  const parts = speakingParts(log, 6);
  assert.equal(parts.length, 2);
  assert.ok(parts[0][0] > 0.8 && parts[1][0] > 4.8 && parts[1][1] === 6);
  const words = wordsFromLines([{ from: 2, to: 4, text: 'one two three' }], 2, 5);
  assert.deepEqual(words.map((w) => w.word), ['one', 'two', 'three']);
  assert.equal(words[0].start, 0);
  assert.equal(captionChunks([{ start: 0, end: 1, word: 'Hi.' }, { start: 1.1, end: 2, word: 'There' }]).length, 2);
  const wav = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVEfmt '), Buffer.alloc(20)]);
  assert.equal(inspect(wav).kind, 'audio');
  assert.match(validate({ platform: 'youtube', text: 'x' }, [{ kind: 'audio' }]).join(' '), /sound file/);
});

async function session() {
  const dataDir = tmpDir();
  // A stand-in for the speech model, so the test needs no download.
  const fake = path.join(dataDir, 'speech.mjs');
  fs.writeFileSync(fake, `console.log(JSON.stringify({ segments: [{ start: 0.2, end: 1.6, text: '', words: [{ start: 0.2, end: 0.8, word: 'Hello' }, { start: 0.9, end: 1.6, word: 'there.' }] }] }));`);
  // And one for the voice: a second of tone for every line it is asked to read.
  const voice = path.join(dataDir, 'voice.cjs');
  fs.writeFileSync(voice, `const fs = require('fs'); const job = JSON.parse(fs.readFileSync(process.argv[2]));
    for (const line of job.lines) require('child_process').execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=300:d=3', line.out]);
    fs.writeFileSync(${JSON.stringify(path.join(dataDir, 'said.json'))}, JSON.stringify(job.lines.map((l) => l.text)));`);
  const config = loadConfig({ ...process.env, BB_WHISPER_PYTHON: process.execPath, BB_WHISPER_SCRIPT: fake, BB_TTS_PYTHON: process.execPath, BB_TTS_SCRIPT: voice }, { dataDir, port: 0, publicUrl: 'http://localhost:8787' });
  const ctx = createContext(config);
  const server = createMcpServer(ctx, 'owner', { local: true });
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test', version: '1' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name, args = {}) => {
    const result = await client.callTool({ name, arguments: args }, undefined, { timeout: 180_000 });
    const text = result.content[0].text;
    return { error: result.isError ? text : null, data: result.isError ? null : JSON.parse(text), image: result.content.find((c) => c.type === 'image') };
  };
  return { dataDir, ctx, client, call };
}

test('a carousel comes back as JPEG slides the person can queue', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, async () => {
  const { dataDir, ctx, client, call } = await session();
  const out = await call('make_media', { kind: 'images', look: { theme: 'signal', handle: '@someone' }, scenes: [{ headline: 'First things *first*' }, { layout: 'list', items: ['One', 'Two'] }] });
  assert.equal(out.error, null);
  assert.equal(out.data.images.length, 2);
  assert.equal(out.image.mimeType, 'image/jpeg');
  const saved = out.data.images[0].saved_to;
  assert.ok(saved.startsWith(path.join(dataDir, 'renders')));
  const [stream] = probe(saved).streams;
  assert.deepEqual([stream.width, stream.height], [1080, 1350]);
  const queued = await call('queue_posts', { posts: [{ platforms: ['instagram'], text: 'Hello', media_ids: out.data.images.map((i) => i.media_id) }] });
  // Nothing is connected and pictures cannot be sent from a computer, so it waits for them to post it.
  assert.deepEqual(queued.data.rejected, []);
  assert.equal(queued.data.queued[0].status, 'ready');
  assert.deepEqual(fs.readdirSync(path.join(dataDir, 'work')), []);
  const bad = await call('make_media', { kind: 'images', scenes: [{ layout: 'photo', headline: 'No photo' }] });
  assert.match(bad.error, /needs a photo/);
  await client.close();
  ctx.store.close?.();
});

test('footage is cut at the pauses, captioned, scored and saved as a social-ready MP4', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, async () => {
  const { dataDir, client, call } = await session();
  const clip = path.join(dataDir, 'talk.mp4');
  // Two bursts of sound with a long pause between them.
  ff('-f', 'lavfi', '-i', 'testsrc2=s=640x360:r=30:d=6', '-f', 'lavfi', '-i', "aevalsrc='if(lt(t,2)+gt(t,4),0.4*sin(2*PI*330*t),0)':s=48000:d=6", '-c:v', 'libx264', '-preset', 'ultrafast', '-c:a', 'aac', '-shortest', clip);
  const added = await call('add_media', { path: clip });
  const seen = await call('inspect_media', { media_id: added.data.media_id, transcript: true });
  assert.equal(seen.data.sound_from_to.length, 2);
  assert.equal(seen.data.transcript, '0.2-1.6 Hello there.');
  assert.equal(seen.data.words, undefined);
  const exact = await call('inspect_media', { media_id: added.data.media_id, words: true });
  assert.equal(exact.data.words, '0.20 Hello|0.90 there.');
  assert.ok(seen.image);
  const made = await call('make_media', {
    kind: 'video',
    captions: 'auto',
    music: { style: 'focus' },
    scenes: [{ media_id: added.data.media_id, remove_silences: true, headline: 'One *fix*' }, { headline: 'Now you *try*', seconds: 1.5 }],
  });
  assert.equal(made.error, null);
  const result = probe(made.data.saved_to);
  const video = result.streams.find((s) => s.codec_type === 'video');
  assert.deepEqual([video.codec_name, video.width, video.height, video.pix_fmt], ['h264', 1080, 1920, 'yuv420p']);
  assert.equal(result.streams.find((s) => s.codec_type === 'audio').codec_name, 'aac');
  const seconds = Number(result.format.duration);
  assert.ok(seconds > 5 && seconds < 6.3, `pause was not cut: ${seconds}`);
  const refused = await call('make_media', { kind: 'video', music: { media_id: added.data.media_id }, scenes: [{ headline: 'Hi there', seconds: 1 }] });
  assert.match(refused.error, /confirm/);
  await client.close();
});

test('a reel is drawn from words alone: typed and chat screens, captions, sound and a new transition', { skip: !hasFfmpeg && 'ffmpeg is not installed' }, async () => {
  const { dataDir, client, call } = await session();
  const shot = path.join(dataDir, 'shot.png');
  ff('-f', 'lavfi', '-i', 'testsrc2=s=1200x900:d=1', '-frames:v', '1', shot);
  const added = await call('add_media', { path: shot });
  const made = await call('make_media', {
    kind: 'video', transition: 'slide',
    scenes: [
      { layout: 'terminal', items: ['$ make it', 'Done'], say: 'One line.' },
      { layout: 'chat', items: ['Hi', 'Hello'], say: 'Then ask.' },
      { layout: 'screen', media_id: added.data.media_id, headline: 'See it', tap: [0.5, 0.5] },
      { layout: 'punch', media_id: added.data.media_id, headline: 'Clear?', flash: true, say: 'My name is [Akshat|Uck-shut].' },
    ],
    voice: 'auto',
  });
  assert.equal(made.error, null);
  const result = probe(made.data.saved_to);
  assert.equal(result.streams.find((s) => s.codec_type === 'video').height, 1920);
  assert.equal(result.streams.find((s) => s.codec_type === 'audio').codec_name, 'aac');
  // Each voiced scene lasts at least as long as its line, and the voice reads the spelling meant for it.
  assert.ok(Number(result.format.duration) > 9);
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(dataDir, 'said.json'))), ['One line.', 'Then ask.', 'My name is Uck-shut.']);
  await client.close();
});

test('the tools stay cheap to carry and still refuse what they refused', async () => {
  const { client, call } = await session();
  const { tools } = await client.listTools();
  // Sent to the model on every turn: a change that grows it past this needs a reason.
  // 0.6.0 raised it from 9500 for log_results, trial reels, collaborators and document posts.
  const size = client.getInstructions().length + JSON.stringify(tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))).length;
  // 0.8.0 raised it from 10200 for drawn screens, screenshot scenes and captions from a scene's words.
  // and from 10500 for the voiceover.
  assert.ok(size < 10800, `tools and instructions are ${size} characters`);
  for (const [args, problem] of [
    [{ kind: 'images', scenes: Array(11).fill({ headline: 'x' }) }, /scenes/],
    [{ kind: 'video', scenes: [{ headline: 'x'.repeat(221) }] }, /scenes\.0\.headline/],
    [{ kind: 'video', scenes: [{ headline: 'x' }], look: { accent: 'red' } }, /#1a2b3c/],
  ]) assert.match((await call('make_media', args)).error, problem);
  const post = { platforms: ['threads'], text: 'Hi' };
  assert.match((await call('queue_posts', { posts: [{ ...post, options: { privacy: 'friends' } }] })).error, /privacy/);
  assert.match((await call('queue_posts', { posts: [{ ...post, per_platform: { threads: { options: { format: 'reel' } } } }] })).error, /format/);
  assert.match((await call('queue_posts', { posts: [{ ...post, platforms: ['myspace'] }] })).error, /platforms/);
  assert.match((await call('edit_post', { post_id: 'x', options: { syntheticMedia: 'yes' } })).error, /syntheticMedia/);
  await client.close();
});
