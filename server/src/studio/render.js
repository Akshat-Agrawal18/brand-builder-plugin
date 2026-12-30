import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { input } from './ffmpeg.js';
import { prepare, svgAt, rasterise, grain, withBar } from './draw.js';
import { compose, captionChunks, captionElements, readingSeconds } from './design.js';
import { clean } from './type.js';
import { shownText, spokenText } from './voice.js';
import { palette } from './themes.js';
import { makeMusic, makeEffects } from './music.js';
import { FORMATS } from './spec.js';

export const FPS = 30;
export const FADE = 0.4;
const VOICE_LEAD = 0.22;
const JOINS = { fade: 'fade', slide: 'smoothup' };
export const MAX_SECONDS = 180;
// The first frame doubles as the cover, so the opening scene starts with its headline already arriving.
const HOOK = 0.95;
const TO_VIDEO = 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p';
const VIDEO = ['-c:v', 'libx264', '-preset', 'fast', '-crf', '18', '-pix_fmt', 'yuv420p', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
const even = (v) => Math.round(v / 2) * 2;
const onFrame = (seconds) => Math.round(seconds * FPS) / FPS;
const raw = (width, height) => ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${width}x${height}`, '-r', String(FPS), '-i', 'pipe:0'];

// Scales a picture into the window: cropped around the focus point, or shown whole over a soft copy.
// The crop comes first, so no pixels are scaled only to be thrown away.
function intoWindow(scene, w, h) {
  const cut = (x, y) => `crop=w='min(iw,ih*${w}/${h})':h='min(ih,iw*${h}/${w})':x='(iw-ow)*${x}':y='(ih-oh)*${y}':exact=1`;
  if (scene.fit === 'fit') {
    // A blur this heavy looks the same drawn at a quarter of the size.
    return `split[a][b];[a]${cut(0.5, 0.5)},scale=${even(w / 4)}:${even(h / 4)},gblur=sigma=9.5,eq=brightness=-0.1:saturation=0.8,scale=${w}:${h}:flags=bicubic[soft];[b]scale=${w}:${h}:force_original_aspect_ratio=decrease:flags=lanczos[whole];[soft][whole]overlay=(W-w)/2:(H-h)/2:format=auto`;
  }
  return `${cut(scene.focus_x, scene.focus_y)},scale=${w}:${h}:flags=lanczos`;
}

function windowOf(layout) {
  const { x, y, w, h } = layout.window;
  return { x: even(x), y: even(y), w: even(w), h: even(h) };
}

// Cuts the pauses out of speech, leaving a short breath either side.
export function speakingParts(log, length) {
  const silences = [];
  let start;
  for (const match of log.matchAll(/silence_(start|end): (-?[\d.]+)/g)) {
    if (match[1] === 'start') start = Math.max(0, Number(match[2]));
    else if (start !== undefined) { silences.push([start, Number(match[2])]); start = undefined; }
  }
  if (start !== undefined) silences.push([start, length]);
  const parts = [];
  let from = 0;
  for (const [a, b] of silences) {
    const cutFrom = a <= 0.05 ? 0 : a + 0.14;
    const cutTo = b >= length - 0.05 ? length : b - 0.12;
    if (cutTo - cutFrom < 0.2) continue;
    if (cutFrom - from > 0.15) parts.push([from, cutFrom]);
    from = cutTo;
  }
  if (length - from > 0.15) parts.push([from, length]);
  return parts.length ? parts : [[0, length]];
}

const between = (parts) => parts.map(([a, b]) => `between(t,${a.toFixed(3)},${b.toFixed(3)})`).join('+');

// The scene's sound as a plain WAV of exactly the scene's length, and how long that is.
async function prepareScene(ff, scene, media, dir, i, needed = 0, voice) {
  const wav = path.join(dir, `sound${i}.wav`);
  const plan = { wav, speech: false };
  if (media?.kind === 'video') {
    const info = await ff.probe(media.path);
    const start = scene.start || 0;
    const end = Math.min(scene.end ?? info.duration, info.duration || scene.end || 0);
    const length = end - start;
    if (!(length >= 0.3)) throw new Error(`Scene ${i + 1}: there is nothing between start and end of that video.`);
    let parts = [[0, length]];
    if (scene.remove_silences && info.hasAudio) {
      const { stderr } = await ff.ffmpeg([...input(media.path, '-ss', String(start), '-t', String(length)), '-vn', '-af', 'silencedetect=noise=-33dB:d=0.45', '-f', 'null', '-']);
      parts = speakingParts(stderr, length);
    }
    Object.assign(plan, { start, length, parts, duration: onFrame(parts.reduce((s, [a, b]) => s + b - a, 0) / scene.speed) });
    if (info.hasAudio && !scene.mute) {
      const filter = `aresample=48000,aselect='${between(parts)}',asetpts=N/SR/TB,atempo=${scene.speed},apad,atrim=0:${plan.duration}`;
      await ff.ffmpeg([...input(media.path, '-ss', String(start), '-t', String(length)), '-vn', '-af', filter, '-ac', '2', '-ar', '48000', '-c:a', 'pcm_s16le', wav]);
      plan.speech = true;
    }
  } else if (voice) {
    // The voice sets the pace: the scene lasts as long as its line, or as long as its motion needs.
    plan.voiced = (await ff.probe(voice)).duration;
    plan.duration = onFrame(Math.max(scene.seconds ?? 0, plan.voiced + VOICE_LEAD + 0.3, needed));
    await ff.ffmpeg([...input(voice), '-af', `loudnorm=I=-16:TP=-1.5:LRA=11,aresample=48000,adelay=${VOICE_LEAD * 1000}:all=1,apad`, '-ac', '2', '-t', String(plan.duration), '-c:a', 'pcm_s16le', wav]);
    return plan;
  } else {
    const spoken = scene.say ? scene.say.split(/\s+/).length * 0.36 + 0.9 : 0;
    plan.duration = onFrame(scene.seconds ?? Math.min(20, Math.max(readingSeconds(scene), spoken, needed)));
  }
  if (!plan.speech) await ff.ffmpeg(['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo', '-t', String(plan.duration), '-c:a', 'pcm_s16le', wav]);
  return plan;
}

// Lines timed on the whole video, turned into word timings inside one scene.
export function wordsFromLines(lines, from, duration) {
  return lines.flatMap((line) => {
    const words = line.text.split(/\s+/).filter(Boolean);
    const total = words.reduce((n, w) => n + w.length + 1, 0);
    let at = line.from;
    return words.map((word) => {
      const span = ((line.to - line.from) * (word.length + 1)) / total;
      const timed = { word, start: at - from, end: at - from + span };
      at += span;
      return timed;
    });
  }).filter((w) => w.start >= -0.05 && w.start < duration);
}

function* frames({ layout, theme, size, duration, leaving, background, chunks, progress, lead = 0, motion }) {
  // The progress line moves on every frame. It is drawn on top, so the rest of the frame is only redrawn when it changes.
  const bar = progress && layout.elements.find((e) => e.progress);
  const still = { ...layout, elements: layout.elements.filter((e) => !e.progress) };
  let previous;
  let pixels;
  const count = Math.round(duration * FPS);
  for (let i = 0; i < count; i++) {
    const time = i / FPS;
    // Drawn frames drift towards the viewer (or away), so nothing ever sits quite still.
    const drift = 0.045 * (time / duration);
    // The very first frame arrives with a punch, so the opening is already moving.
    const punch = lead && time < 0.5 ? 0.08 * (1 - time / 0.5) ** 3 : 0;
    const push = layout.background && !layout.window && motion !== 'none' ? (motion === 'zoom_out' ? 1.045 - drift : 1 + drift) + punch : 1;
    let scene = { ...still, push };
    const chunk = chunks?.find((c) => time >= c.from && time < c.to);
    if (chunk) scene = { ...scene, elements: [...still.elements, ...captionElements(chunk, time, theme, size, layout.captionAt)] };
    const svg = svgAt(scene, time + lead, { ...size, background, duration: duration + lead, leaving });
    if (svg !== previous) { pixels = rasterise(svg); previous = svg; }
    yield bar ? withBar(pixels, size.width, bar.rect, (progress.from + time) / progress.total) : pixels;
  }
}

// Two soft lights drifting over the background colour, drawn small and scaled up.
function backdrop(layout, { width, height }, duration, from) {
  const [w, h] = [Math.round(width / 8), Math.round(height / 8)];
  const t = `(T+${from.toFixed(3)})`;
  const light = (x, y, spread) => `exp(-(pow(X-${w}*(${x})\,2)+pow(Y-${h}*(${y})\,2))/${Math.round((w * spread) ** 2)})`;
  const one = light(`0.22+0.26*sin(${t}*0.7)`, `0.24+0.1*cos(${t}*0.5)`, 0.5);
  const two = light(`0.8+0.2*cos(${t}*0.55)`, `0.74+0.1*sin(${t}*0.65)`, 0.6);
  const channel = (i) => {
    const base = parseInt(layout.background.slice(i, i + 2), 16);
    const step = parseInt(layout.glow.slice(i, i + 2), 16) - base;
    return `'${base}+(${step})*(0.26*${one}+0.16*${two})'`;
  };
  return `color=c=black:s=${w}x${h}:r=${FPS}:d=${duration + 1},format=gbrp,geq=r=${channel(1)}:g=${channel(3)}:b=${channel(5)},scale=${width}:${height}:flags=bicubic,format=rgb24[bg]`;
}

async function renderClip(ff, { layout, scene, media, plan, theme, size, leaving, chunks, progress, lead, out }) {
  const { width, height } = size;
  const duration = plan.duration;
  const count = Math.round(duration * FPS);
  const sound = input(plan.wav);
  const moving = !layout.window && !layout.figure && scene.motion !== 'none';
  const art = frames({ layout, theme, size, duration, leaving, chunks, progress, lead, motion: scene.motion, background: layout.window || layout.figure || moving ? null : layout.background });
  const tail = ['-map', '[v]', '-map', '1:a', ...VIDEO, '-r', String(FPS), '-c:a', 'pcm_s16le', '-frames:v', String(count), '-t', String(duration), out];
  if (layout.camera) {
    const { x, y, w, h } = windowOf(layout);
    const [ax, ay, aw, ah] = layout.area;
    const { zoom, x: fx, y: fy, start, length } = layout.camera;
    const still = scene.motion === 'none';
    // Eased from nought to one: over the move to the marked spot, or slowly over the whole scene.
    const share = still ? '0' : length ? `clip((on-${((start - lead) * FPS).toFixed(1)})/${(length * FPS).toFixed(1)},0,1)` : `on/${count}`;
    const eased = `st(0,${share});st(1,ld(0)*ld(0)*(3-2*ld(0)))`;
    const move = `${eased};`;
    const chain = `[2:v]crop=iw*${aw}:ih*${ah}:iw*${ax}:ih*${ay},scale=${w * 3}:${h * 3}:flags=lanczos,zoompan=z='${move}1+${(zoom - 1).toFixed(3)}*ld(1)':x='${move}iw*(0.5+${(fx - 0.5).toFixed(4)}*ld(1))-iw/zoom/2':y='${move}ih*(0.5+${(fy - 0.5).toFixed(4)}*ld(1))-ih/zoom/2':d=${count}:s=${w}x${h}:fps=${FPS},format=rgb24[m]`;
    const filter = `${backdrop(layout, size, duration, progress.from)};${chain};[bg][m]overlay=${x}:${y}:format=rgb:eof_action=repeat[under];[under][0:v]overlay=0:0:format=rgb:alpha=premultiplied:eof_action=repeat,${TO_VIDEO}[v]`;
    return ff.pipe([...raw(width, height), ...sound, ...input(media.path), '-filter_complex', filter, ...tail], art);
  }
  if (layout.figure) {
    // Their logo or cut-out as a figure lit from behind: a red glow, a bright rim, the body left in shadow.
    const { x, y, w, h } = layout.figure;
    const lift = `${y}+${Math.round(h / 60)}*sin((t+${progress.from.toFixed(3)})*2)`;
    const pad = Math.round(w * 0.2);
    const tone = (r, g, b) => `lutrgb=r='${r}':g='${g}':b='${b}'`;
    const chain = `[2:v]format=rgba,scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w + pad * 2}:${h + pad * 2}:(ow-iw)/2:(oh-ih)/2:color=black@0,split=3[a][b][c];[a]${tone(255, 46, 28)},gblur=sigma=${Math.round(w / 14)}[glow];[b]${tone(255, 96, 70)}[rim];[c]${tone('if(gt(val,200),255,val*0.1)', 'if(gt(val,200),48,val*0.1)', 'if(gt(val,200),30,val*0.12)')}[body]`;
    const at = (dx) => `x=${x - pad + dx}:y='${lift}-${pad}+${dx}':format=rgb:eof_action=repeat`;
    const filter = `${backdrop(layout, size, duration, progress.from)};${chain};[bg][glow]overlay=${at(0)}[one];[one][rim]overlay=${at(-6)}[two];[two][body]overlay=${at(0)}[under];[under][0:v]overlay=0:0:format=rgb:alpha=premultiplied:eof_action=repeat,${TO_VIDEO}[v]`;
    return ff.pipe([...raw(width, height), ...sound, ...input(media.path), '-filter_complex', filter, ...tail], art);
  }
  if (moving) {
    const filter = `${backdrop(layout, size, duration, progress.from)};[bg][0:v]overlay=0:0:format=rgb:alpha=premultiplied,${TO_VIDEO}[v]`;
    return ff.pipe([...raw(width, height), ...sound, '-filter_complex', filter, ...tail], art);
  }

  if (!layout.window) return ff.pipe([...raw(width, height), ...sound, '-filter_complex', `[0:v]${TO_VIDEO}[v]`, ...tail], art);

  const { x, y, w, h } = windowOf(layout);
  let source;
  let chain;
  if (media.kind === 'video') {
    source = input(media.path, '-ss', String(plan.start), '-t', String(plan.length));
    chain = `[2:v]fps=${FPS},select='${between(plan.parts)}',setpts=N/${FPS}/TB,setpts=PTS/${scene.speed},fps=${FPS},tpad=stop_mode=clone:stop_duration=2,${intoWindow(scene, w, h)},format=rgb24[m]`;
  } else if (scene.motion !== 'none' && scene.fit !== 'fit') {
    // Zooming a picture three times the size keeps the slow movement free of jitter.
    const zoom = scene.motion === 'zoom_out' ? `1.07-0.07*on/${count}` : `1+0.07*on/${count}`;
    source = input(media.path);
    chain = `[2:v]${intoWindow(scene, w * 3, h * 3)},zoompan=z='${zoom}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${count}:s=${w}x${h}:fps=${FPS},format=rgb24[m]`;
  } else {
    source = input(media.path, '-loop', '1', '-framerate', String(FPS), '-t', String(duration));
    chain = `[2:v]${intoWindow(scene, w, h)},format=rgb24[m]`;
  }
  const back = `0x${theme.background.slice(1)}`;
  const filter = `${chain};color=c=${back}:s=${width}x${height}:r=${FPS}:d=${duration + 1},format=rgb24[bg];[bg][m]overlay=${x}:${y}:format=rgb:eof_action=repeat[under];[under][0:v]overlay=0:0:format=rgb:alpha=premultiplied:eof_action=repeat,${TO_VIDEO}[v]`;
  return ff.pipe([...raw(width, height), ...sound, ...source, '-filter_complex', filter, ...tail], art);
}

// Two scenes are drawn side by side on a machine with cores to spare. A third gained nothing when measured.
const atOnce = () => (os.availableParallelism() >= 4 ? 2 : 1);

// Runs work on every item, `limit` at a time. The first failure stops new ones and is thrown once the rest have ended.
export async function together(limit, items, work) {
  let next = 0;
  let failed;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length && !failed) {
      try {
        await work(items[next++]);
      } catch (error) {
        failed ||= error;
      }
    }
  }));
  if (failed) throw failed;
}

async function join(ff, clips, durations, transition, dir) {
  const out = path.join(dir, 'joined.mkv');
  if (transition !== 'cut' && clips.length > 1) {
    let video = '[0:v]';
    let audio = '[0:a]';
    let length = durations[0];
    const steps = [];
    for (let i = 1; i < clips.length; i++) {
      steps.push(`${video}[${i}:v]xfade=transition=${JOINS[transition]}:duration=${FADE}:offset=${(length - FADE).toFixed(3)}[v${i}]`);
      steps.push(`${audio}[${i}:a]acrossfade=d=${FADE}[a${i}]`);
      video = `[v${i}]`;
      audio = `[a${i}]`;
      length += durations[i] - FADE;
    }
    await ff.ffmpeg([...clips.flatMap((c) => input(c)), '-filter_complex', steps.join(';'), '-map', video, '-map', audio, ...VIDEO, '-c:a', 'pcm_s16le', out]);
    return { file: out, length };
  }
  const list = path.join(dir, 'clips.txt');
  fs.writeFileSync(list, clips.map((c) => `file '${path.basename(c)}'`).join('\n'));
  await ff.ffmpeg([...input(list, '-f', 'concat', '-safe', '0'), '-c', 'copy', out]);
  return { file: out, length: durations.reduce((a, b) => a + b, 0) };
}

// Adds music and voice-over under any speech, and sets the loudness social apps expect.
async function finish(ff, { joined, length, talking, music, voice, effects, dir, out }) {
  const args = [...input(joined)];
  const steps = [];
  let speech = '[0:a]';
  let inputs = 1;
  if (voice) {
    args.push(...input(voice.path));
    steps.push(`[${inputs}:a]aresample=48000,aformat=channel_layouts=stereo,apad[vo];[0:a][vo]amix=inputs=2:duration=first:normalize=0[sp]`);
    speech = '[sp]';
    inputs++;
  }
  let mixed = speech;
  if (music) {
    args.push('-stream_loop', '-1', ...input(music.path));
    const tone = music.made ? 'highpass=f=40,lowpass=f=6500,aecho=0.8:0.7:70:0.22,' : '';
    const fadeOut = Math.max(0, length - 1.4).toFixed(2);
    steps.push(`[${inputs}:a]aresample=48000,aformat=channel_layouts=stereo,${tone}volume=${music.volume},atrim=0:${length.toFixed(3)},afade=t=in:d=0.3,afade=t=out:st=${fadeOut}:d=1.4[mu]`);
    if (talking || voice) steps.push(`${speech}asplit[say][key];[mu][key]sidechaincompress=threshold=0.02:ratio=6:attack=25:release=380[low];[say][low]amix=inputs=2:duration=first:normalize=0[mix]`);
    else steps.push(`${speech}[mu]amix=inputs=2:duration=first:normalize=0[mix]`);
    mixed = '[mix]';
  }
  if (effects) {
    args.push(...input(effects));
    // Music takes one input of its own, so the effects come after whatever is already there.
    steps.push(`[${inputs + (music ? 1 : 0)}:a]aresample=48000,aformat=channel_layouts=stereo,apad[fx];${mixed}[fx]amix=inputs=2:duration=first:normalize=0[all]`);
    mixed = '[all]';
  }
  const audible = talking || voice || music || effects;
  if (audible) steps.push(`${mixed}loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000[a]`);
  await ff.ffmpeg([
    ...args,
    ...(steps.length ? ['-filter_complex', steps.join(';')] : []),
    '-map', '0:v', '-map', audible ? '[a]' : '0:a',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-movflags', '+faststart', '-t', length.toFixed(3), out,
  ]);
}

// What the Instagram research asks of a Reel that can be checked from the scenes.
export function playbook(spec, seconds) {
  if (spec.format !== 'vertical') return [];
  const notes = [];
  const first = spec.scenes[0];
  const title = clean(first.headline || first.number || '');
  if (!title) notes.push('Reel check: frame one has no title. Put the stake on screen from the first frame.');
  else if (title.replaceAll('*', '').split(/\s+/).length > 9) notes.push('Reel check: the opening title is over 9 words. Cut it so it reads in a second.');
  if (seconds > 60) notes.push(`Reel check: ${Math.round(seconds)} s is long. 20-40 s suits a series part.`);
  if (spec.scenes.at(-1).layout === 'end') notes.push('Reel check: it ends on a goodbye card. End on a line that leads back into frame one.');
  if (spec.scenes.length > 1 && spec.scenes.some((s, i) => !s.headline && !s.say && !s.number && !s.items?.length && i)) notes.push('Reel check: a scene says nothing with the sound off.');
  return notes;
}

/**
 * media(id) resolves a media_id to { path, kind } for this person.
 * transcribe(wav) returns timed words, or throws with advice.
 */
export async function renderVideo({ ff, spec, dir, media, transcribe, speak, look = {}, progress }) {
  await prepare();
  const [width, height] = FORMATS[spec.format];
  const size = { width, height };
  const style = { ...look, ...spec.look };
  const theme = palette(style.theme, style);
  const notes = [...theme.notes];
  const fade = spec.transition !== 'cut';
  const clips = [];
  const durations = [];
  const layouts = [];
  const events = [];
  let talking = false;
  let offset = 0;

  const sources = spec.scenes.map((scene, i) => {
    if (!scene.media_id) return null;
    const found = media(scene.media_id);
    if (found.kind === 'audio') throw new Error(`Scene ${i + 1}: a sound file goes in "music" or "voiceover_media_id", not in a scene.`);
    return found;
  });

  // Lay every scene out first, so a text that does not fit is reported before any slow work.
  spec.scenes.forEach((scene, i) => {
    try {
      layouts.push(compose(scene, theme, size, { handle: style.handle, series: style.series, media: sources[i]?.kind, source: sources[i] }));
    } catch (error) {
      throw new Error(`Scene ${i + 1}: ${error.message}`);
    }
  });

  // The script is read first, because each scene lasts as long as its line.
  const voiced = spec.scenes.map((scene, i) => Boolean(spec.voice && scene.say && sources[i]?.kind !== 'video'));
  const voices = [];
  if (voiced.some(Boolean)) {
    progress?.('reading the script aloud');
    const made = await speak(spec.scenes.filter((_, i) => voiced[i]).map((s) => spokenText(s.say)), { voice: spec.voice, dir });
    if (made.note) notes.push(made.note);
    let next = 0;
    voiced.forEach((yes, i) => { if (yes) voices[i] = made.files[next++]; });
  }
  if (spec.voice && !voiced.some(Boolean)) notes.push('No voiceover: give each scene a "say".');

  const plans = [];
  let total = 0;
  for (const [i, scene] of spec.scenes.entries()) {
    progress?.(`sound for scene ${i + 1} of ${spec.scenes.length}`);
    const pause = voices[i] ? 0.4 : layouts[i].camera ? 1.4 : 1;
    const needed = (layouts[i].settled || 0) - (i === 0 ? HOOK : 0) + pause;
    plans.push(await prepareScene(ff, scene, sources[i], dir, i, needed, voices[i]));
    total += plans[i].duration - (fade && i ? FADE : 0);
    if (total > MAX_SECONDS) throw new Error(`That is over ${MAX_SECONDS / 60} minutes. Make a shorter video.`);
  }

  // Words and timings are worked out in order; the pictures can then be drawn side by side.
  const jobs = [];
  for (const [i, scene] of spec.scenes.entries()) {
    const plan = plans[i];
    let chunks;
    if (spec.captions === 'auto' && plan.speech) {
      progress?.(`captions for scene ${i + 1}`);
      chunks = captionChunks(await transcribe(plan.wav));
    } else if (Array.isArray(spec.captions)) {
      chunks = captionChunks(wordsFromLines(spec.captions, offset, plan.duration));
    } else if (scene.say) {
      const [from, to] = plan.voiced ? [VOICE_LEAD, VOICE_LEAD + plan.voiced] : [0.2, Math.max(0.8, plan.duration - 0.35)];
      chunks = captionChunks(wordsFromLines([{ from, to, text: clean(shownText(scene.say)) }], 0, plan.duration));
    }
    talking ||= plan.speech || Boolean(plan.voiced);
    const out = path.join(dir, `clip${i}.mkv`);
    if (i) events.push({ kind: 'whoosh', at: offset - 0.08 });
    else if (!layouts[0].sounds?.some((s) => s.kind === 'hit')) events.push({ kind: 'hit', at: 0 });
    for (const s of layouts[i].sounds || []) {
      const at = Math.max(s.kind === 'hit' ? 0 : -1, s.at - (i === 0 ? HOOK : 0));
      if (at >= 0 && at < plan.duration) events.push({ kind: s.kind, at: offset + at });
    }
    jobs.push({ layout: layouts[i], scene, media: sources[i], plan, theme, size, chunks, out, leaving: !fade && i < spec.scenes.length - 1, progress: { from: offset, total }, lead: i === 0 ? HOOK : 0 });
    clips.push(out);
    durations.push(plan.duration);
    offset += plan.duration - (fade ? FADE : 0);
  }
  let finished = 0;
  progress?.(`drawing ${jobs.length} scene${jobs.length > 1 ? 's' : ''}`);
  await together(atOnce(), jobs, async (job) => {
    await renderClip(ff, job);
    progress?.(`${++finished} of ${jobs.length} scenes drawn`);
  });

  progress?.('joining and mixing');
  const { file: joined, length } = await join(ff, clips, durations, spec.transition, dir);

  let voice;
  if (spec.voiceover_media_id) {
    voice = media(spec.voiceover_media_id);
    if (voice.kind !== 'audio' && voice.kind !== 'video') throw new Error('voiceover_media_id must be a sound or video file.');
  }
  let music;
  if (spec.music?.media_id) {
    if (!spec.music.rights_confirmed) throw new Error('Ask the person to confirm they may publish that music, then set music.rights_confirmed.');
    const own = media(spec.music.media_id);
    if (own.kind === 'image') throw new Error('music.media_id must be a sound file.');
    music = { path: own.path, volume: spec.music.volume ?? 0.35 };
  } else if (spec.music?.style) {
    const wav = path.join(dir, 'music.wav');
    fs.writeFileSync(wav, makeMusic(spec.music.style));
    // Under a voice the music sits well back, so every word stays clear.
    music = { path: wav, made: true, volume: spec.music.volume ?? (voices.length ? 0.11 : 0.45) };
  }

  let effects;
  if (spec.sound_effects && events.length) {
    effects = path.join(dir, 'effects.wav');
    fs.writeFileSync(effects, makeEffects(events, length));
  }

  const out = path.join(dir, 'final.mp4');
  await finish(ff, { joined, length, talking, music, voice, effects, dir, out });

  // Frames to check: each scene once it has settled.
  let at = 0;
  const moments = durations.map((d) => {
    const moment = at + Math.max(0, d - (fade ? FADE : 0) - 0.45);
    at += d - (fade ? FADE : 0);
    return moment;
  });
  return { file: out, seconds: length, width, height, moments, notes: [...notes, ...playbook(spec, length)] };
}

export async function renderImages({ ff, spec, dir, media, look = {} }) {
  await prepare();
  const [width, height] = FORMATS[spec.format];
  const size = { width, height };
  const style = { ...look, ...spec.look };
  const theme = palette(style.theme, style);
  const files = [];
  const count = spec.slides.length;

  const layouts = spec.slides.map((slide, i) => {
    const source = slide.media_id ? media(slide.media_id) : null;
    if (source && source.kind !== 'image') throw new Error(`Slide ${i + 1}: only a photo can go in a still image.`);
    try {
      if (slide.layout === 'punch' && slide.media_id) throw new Error(`Slide ${i + 1}: a picture in "punch" is for video.`);
      if (slide.layout === 'screen') throw new Error(`Slide ${i + 1}: "screen" is for video. Use "photo" for a still.`);
      return { layout: compose({ ...slide, say: undefined }, theme, size, { index: i, count, handle: style.handle, series: style.series, media: source?.kind }), source, slide };
    } catch (error) {
      throw new Error(`Slide ${i + 1}: ${error.message}`);
    }
  });

  for (const [i, { layout, source, slide }] of layouts.entries()) {
    const out = path.join(dir, `slide${i + 1}.jpg`);
    const background = layout.window ? null : layout.background;
    const pixels = rasterise(svgAt(layout, 1e6, { ...size, background, duration: 2e6, leaving: false }));
    const still = ['-frames:v', '1', '-pix_fmt', 'yuvj444p', '-q:v', '2', out];
    if (!layout.window) {
      await ff.pipe([...raw(width, height), ...still], [grain(pixels, width, theme.grain)]);
    } else {
      const { x, y, w, h } = windowOf(layout);
      const back = `0x${theme.background.slice(1)}`;
      const filter = `[1:v]${intoWindow(slide, w, h)},format=rgb24[m];color=c=${back}:s=${width}x${height},format=rgb24[bg];[bg][m]overlay=${x}:${y}:format=rgb[under];[under][0:v]overlay=0:0:format=rgb:alpha=premultiplied[v]`;
      await ff.pipe([...raw(width, height), ...input(source.path), '-filter_complex', filter, '-map', '[v]', ...still], [pixels]);
    }
    files.push(out);
  }
  return { files, width, height, notes: [...theme.notes] };
}

const PREVIEW_AREA = 90_000;

// One small picture showing several frames, so the result can be looked over.
export async function contactSheet({ ff, result, dir }) {
  const out = path.join(dir, 'preview.jpg');
  const many = result.files?.length ?? result.moments.length;
  const shown = Math.min(6, many);
  const picks = Array.from({ length: shown }, (_, i) => (shown === 1 ? 0 : Math.round((i * (many - 1)) / (shown - 1))));
  const columns = shown <= 3 ? shown : Math.ceil(shown / 2);
  const rows = Math.ceil(shown / columns);
  // The model pays for the preview by its pixels, so a frame gets the same area whatever its shape:
  // large enough to spot a stranded word or a covered face, at about 115 tokens a frame.
  const width = (area) => 2 * Math.round(Math.sqrt((area * result.width) / result.height) / 2);
  const cell = width(PREVIEW_AREA);
  const sheet = `scale=${cell}:-2:flags=lanczos,tile=${columns}x${rows}:padding=8:margin=8:color=0x77736C`;
  // A finished video is read only at the moments shown, not decoded from start to end.
  const inputs = picks.flatMap((i) => (result.files ? input(result.files[i]) : input(result.file, '-ss', Math.max(0, result.moments[i] - 0.001).toFixed(3))));
  const graph = shown === 1
    ? `[0:v]scale=${width(PREVIEW_AREA * 2.5)}:-2:flags=lanczos[s]`
    : `${picks.map((_, i) => `[${i}:v]trim=end_frame=1,setpts=PTS-STARTPTS[f${i}];`).join('')}${picks.map((_, i) => `[f${i}]`).join('')}concat=n=${shown}:v=1:a=0,${sheet}[s]`;
  await ff.ffmpeg([...inputs, '-filter_complex', graph, '-map', '[s]', '-frames:v', '1', '-q:v', '4', out]);
  return out;
}
