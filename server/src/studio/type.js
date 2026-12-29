import fs from 'node:fs';
import opentypeModule from 'opentype.js';
import { asset } from './ffmpeg.js';

// Type is set here, not by the renderer, so every line break and measurement is exact.
const opentype = opentypeModule.default || opentypeModule;

const FACES = {
  serif: ['InstrumentSerif-Regular.ttf', 'InstrumentSerif-Regular-Ext.ttf', 'Inter-Medium.otf'],
  serifItalic: ['InstrumentSerif-Italic.ttf', 'InstrumentSerif-Italic-Ext.ttf', 'Inter-Medium.otf'],
  grotesk: ['Bricolage-ExtraBold.ttf', 'Bricolage-ExtraBold-Ext.ttf', 'Inter-ExtraBold.otf'],
  groteskSemi: ['Bricolage-SemiBold.ttf', 'Bricolage-SemiBold-Ext.ttf', 'Inter-Bold.otf'],
  sans: ['Inter-Medium.otf'],
  sansBold: ['Inter-Bold.otf'],
};

const loaded = new Map();
function font(file) {
  if (!loaded.has(file)) {
    const bytes = fs.readFileSync(asset(`fonts/${file}`));
    loaded.set(file, opentype.parse(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)));
  }
  return loaded.get(file);
}

// Emoji are dropped because these fonts cannot draw them.
export const clean = (text) =>
  String(text ?? '')
    .replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}\u{20E3}]/gu, '')
    .replace(/[ \t]+/g, ' ')
    .trim();

// One glyph per character, each from the first font in the face that has it.
function shape(text, face) {
  const files = FACES[face];
  const out = [];
  for (const char of text) {
    let found;
    for (const file of files) {
      const f = font(file);
      if (f.charToGlyphIndex(char)) {
        found = { font: f, glyph: f.charToGlyph(char) };
        break;
      }
    }
    if (!found) {
      if (/\s/.test(char)) found = { font: font(files[0]), glyph: font(files[0]).charToGlyph(' ') };
      else throw new Error(`The built-in fonts cannot draw "${char}". For now, on-screen text must be in a Latin alphabet.`);
    }
    out.push(found);
  }
  return out;
}

// Walks a run of text, giving each glyph its pen position. Returns the advance width.
function layoutRun(text, face, size, tracking, visit) {
  let x = 0;
  let previous;
  for (const item of shape(text, face)) {
    const scale = size / item.font.unitsPerEm;
    if (previous && previous.font === item.font) x += item.font.getKerningValue(previous.glyph, item.glyph) * scale;
    visit?.(item, x, scale);
    x += item.glyph.advanceWidth * scale + tracking * size;
    previous = item;
  }
  return x;
}

export const widthOf = (text, face, size, tracking = 0) => Math.max(0, layoutRun(text, face, size, tracking) - tracking * size);

export function capHeight(face, size) {
  const f = font(FACES[face][0]);
  return ((f.tables.os2?.sCapHeight || f.ascender * 0.72) / f.unitsPerEm) * size;
}

// Path data for one run starting at (x, baseline).
export function pathFor(text, face, size, tracking, x, baseline) {
  let d = '';
  layoutRun(text, face, size, tracking, ({ glyph, font: f }, offset) => {
    d += glyph.getPath(x + offset, baseline, size, {}, f).toPathData(2);
  });
  return d;
}

// "*words*" are the emphasised ones. Returns paragraphs of words; a word is one or more runs.
export function words(text) {
  const source = clean(text);
  const paired = (source.match(/\*/g)?.length || 0) % 2 === 0;
  let emphasis = false;
  return source.split(/\n+/).map((line) => {
    const out = [];
    let word = [];
    let run = '';
    const endRun = () => { if (run) word.push({ text: run, em: emphasis }); run = ''; };
    const endWord = () => { endRun(); if (word.length) out.push(word); word = []; };
    for (const char of line) {
      if (char === '*' && paired) { endRun(); emphasis = !emphasis; } else if (char === ' ') endWord();
      else run += char;
    }
    endWord();
    return out;
  }).filter((line) => line.length);
}

function measure(word, style) {
  return word.reduce((sum, run) => sum + widthOf(run.text, run.em ? style.emFace || style.face : style.face, style.size, style.tracking), 0);
}

function greedy(widths, space, max) {
  const lines = [[]];
  let used = 0;
  widths.forEach((w, i) => {
    const line = lines[lines.length - 1];
    if (line.length && used + space + w > max) { lines.push([i]); used = w; } else { used += (line.length ? space : 0) + w; line.push(i); }
  });
  return lines;
}

// Wraps so that lines come out near the same length, with no lonely last word.
function wrap(paragraph, style, max) {
  const widths = paragraph.map((w) => measure(w, style));
  const space = widthOf(' ', style.face, style.size) + style.tracking * style.size * 2;
  const count = greedy(widths, space, max).length;
  let low = Math.max(...widths);
  let high = max;
  while (high - low > 4) {
    const middle = (low + high) / 2;
    if (greedy(widths, space, middle).length > count) low = middle;
    else high = middle;
  }
  return greedy(widths, space, Math.max(high, Math.min(max, Math.max(...widths)))).map((indexes) => ({
    words: indexes.map((i) => paragraph[i]),
    width: indexes.reduce((sum, i) => sum + widths[i], 0) + space * (indexes.length - 1),
    space,
    widest: Math.max(...indexes.map((i) => widths[i])),
  }));
}

/**
 * The largest size at which the text sits inside the box.
 * options: face, emFace, max, min, width, height, lines, leading, tracking
 */
export function fit(text, options) {
  const paragraphs = Array.isArray(text) ? text : words(text);
  if (!paragraphs.length) return null;
  const { max, min, width, height = Infinity, lines: maxLines = 99, leading = 1.2, pairs = false } = options;
  const attempt = (size, noLonely) => {
    const style = { face: options.face, emFace: options.emFace, size, tracking: options.tracking || 0 };
    const wrapped = paragraphs.map((p) => wrap(p, style, width));
    const lines = wrapped.flat();
    const tall = size * leading * (lines.length - 1) + capHeight(style.face, size);
    const fits = lines.length <= maxLines && tall <= height && lines.every((l) => l.width <= width + 1 && l.widest <= width + 1);
    // No line with a single word on it, unless the whole paragraph is one or two words long.
    const tidy = !noLonely || wrapped.every((set, i) => paragraphs[i].length < 3 || set.every((l) => l.words.length > 1));
    return fits && tidy ? { ...style, lines, leading: size * leading, height: tall, width: Math.max(...lines.map((l) => l.width)), cap: capHeight(style.face, size) } : null;
  };
  if (pairs) {
    for (let size = max; size >= Math.max(min, max * 0.7); size *= 0.97) {
      const block = attempt(size, true);
      if (block) return block;
    }
  }
  for (let size = max; ; size = Math.max(min, size * 0.96)) {
    const block = attempt(size, false);
    if (block) return block;
    if (size <= min) {
      const shown = paragraphs.flat().map((w) => w.map((r) => r.text).join('')).join(' ').slice(0, 60);
      throw new Error(`This text is too long to look good here: "${shown}". Shorten it or split it over two scenes.`);
    }
  }
}

// Turns a fitted block into drawable lines. x is the left edge (or centre), top is the cap height of line one.
export function setBlock(block, { x, top, align = 'left', fill, emFill }) {
  return block.lines.map((line, i) => {
    const baseline = top + block.cap + block.leading * i;
    const first = line.words[0][0];
    const [start] = shape(first.text.slice(0, 1) || ' ', first.em ? block.emFace || block.face : block.face);
    // Nudge by the side bearing so large letters line up optically with small ones.
    const bearing = align === 'left' ? (start.glyph.leftSideBearing || 0) * (block.size / start.font.unitsPerEm) : 0;
    let pen = align === 'centre' ? x - line.width / 2 : align === 'right' ? x - line.width : x - bearing;
    const paths = new Map();
    for (const word of line.words) {
      for (const run of word) {
        const face = run.em ? block.emFace || block.face : block.face;
        const colour = run.em ? emFill || fill : fill;
        paths.set(colour, (paths.get(colour) || '') + pathFor(run.text, face, block.size, block.tracking, pen, baseline));
        pen += widthOf(run.text, face, block.size, block.tracking) + block.tracking * block.size;
      }
      pen += line.space - block.tracking * block.size;
    }
    return { baseline, paths: [...paths].map(([colour, d]) => ({ d, fill: colour })), left: align === 'centre' ? x - line.width / 2 : align === 'right' ? x - line.width : x, width: line.width };
  });
}
