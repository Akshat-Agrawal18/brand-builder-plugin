import { fit, setBlock, widthOf, pathFor, capHeight, clean } from './type.js';
import { contrast, flood } from './themes.js';

/*
 * Layouts. One grid, one focal point, one accent. Motion follows reading order:
 * the headline leads, everything else supports, rules only fade.
 */
export const LAYOUTS = ['cover', 'statement', 'number', 'list', 'quote', 'photo', 'footage', 'end'];
const LIGHT = '#F6F4EF';

export function grid(width, height) {
  const u = Math.min(width, height) / 1080;
  const tall = height / width > 1.5;
  const wide = width > height;
  // Upright video keeps a deep bottom margin clear for each app's own buttons and caption.
  const side = (wide ? 128 : tall ? 96 : 88) * u;
  const head = (tall ? 200 : 72) * u;
  const foot = (tall ? 400 : wide ? 72 : 84) * u;
  // Upright video is watched on a phone at arm's length, so its type is set a step larger.
  return { width, height, u, k: tall ? u * 1.14 : u, tall, wide, side, x: side, w: width - side * 2, head, top: head + 108 * u, bottom: height - foot };
}

const STAGGER = [0, 0.09, 0.165, 0.23, 0.29, 0.34, 0.39];
const delay = (i) => STAGGER[i] ?? 0.39 + (i - 6) * 0.045;

function type(theme, g, context) {
  const grotesk = theme.display === 'grotesk';
  const display = (text, max, min, width, lines, height) =>
    fit(text, {
      face: grotesk ? 'grotesk' : 'serif',
      emFace: grotesk ? 'grotesk' : 'serifItalic',
      max: max * g.k * (grotesk ? 0.82 : 1),
      min: min * g.u * (grotesk ? 0.86 : 1),
      width,
      height,
      lines,
      leading: grotesk ? 1.02 : 0.99,
      tracking: grotesk ? -0.028 : -0.008,
      pairs: true,
    });
  const body = (text, size = 42, width = Math.min(g.w, 800 * g.u), lines = 5) =>
    fit(text, { face: 'sans', emFace: 'sansBold', max: size * g.k, min: size * 0.8 * g.u, width, lines, leading: 1.45, tracking: -0.006 });
  const kicker = (text, width = g.w) =>
    fit(clean(text).toUpperCase(), { face: 'sansBold', max: 29 * g.k, min: 22 * g.u, width, lines: 2, leading: 1.5, tracking: 0.16 });
  return { display, body, kicker, grotesk, context };
}

// Line elements for a fitted block, each with its own reveal.
function lines(block, options, motion) {
  return setBlock(block, options).map((line, i) => ({
    paths: line.paths,
    clip:
      motion.kind === 'mask'
        ? { x: line.left - block.size * 0.4, y: line.baseline - block.size * 1.02, w: line.width + block.size * 0.8, h: block.size * 1.36 }
        : undefined,
    anim: { ...motion, at: motion.at + (motion.kind === 'mask' ? delay(i) : i * 0.05), dist: motion.dist ?? block.size * 1.1 },
  }));
}

const rect = (x, y, w, h, fill, anim = { kind: 'fade', at: 0, dur: 0.4 }, extra = {}) => ({ rect: { x, y, w, h, fill, ...extra }, anim });
const mask = (at) => ({ kind: 'mask', at, dur: 0.78 });
const rise = (at, g, dist = 22) => ({ kind: 'rise', at, dur: 0.6, dist: dist * g.u });
const fade = (at) => ({ kind: 'fade', at, dur: 0.45 });
const lastStart = (elements) => Math.max(0, ...elements.map((e) => e.anim.at));

// Stacks blocks with gaps and places the group at a share of the free height (0.5 is dead centre).
function place(parts, top, bottom, share) {
  const total = parts.reduce((sum, p) => sum + p.height + p.gap, 0) - (parts.at(-1)?.gap || 0);
  let y = top + Math.max(0, (bottom - top - total) * share);
  const elements = [];
  for (const part of parts) {
    elements.push(...part.build(y, lastStart(elements)));
    y += part.height + part.gap;
  }
  return elements;
}

function runningHead(g, ink, muted, { handle, series, index, count }, rule = true) {
  const size = 27 * g.u;
  const baseline = g.head + capHeight('sansBold', size);
  const elements = [];
  const name = clean(handle);
  if (name) elements.push({ paths: [{ d: pathFor(name, 'sansBold', size, 0.01, g.x, baseline), fill: ink }], static: true });
  const right = count > 1 ? `${index + 1} / ${count}` : clean(series);
  if (right) elements.push({ paths: [{ d: pathFor(right, 'sans', size, 0.01, g.x + g.w - widthOf(right, 'sans', size, 0.01), baseline), fill: muted }], static: true });
  if (rule && elements.length) {
    elements.push({ rect: { x: g.x, y: g.head + 52 * g.u, w: g.w, h: Math.max(1.5, 1.6 * g.u), fill: ink, opacity: 0.18 }, static: true });
    elements.push({ rect: { x: g.x, y: g.head + 52 * g.u - 0.7 * g.u, w: g.w, h: 3 * g.u, fill: ink, opacity: 0.75 }, static: true, progress: true });
  }
  return elements;
}

function swipe(g, ink) {
  const size = 24 * g.u;
  const baseline = g.bottom + (g.tall ? 40 * g.u : 0);
  const label = 'SWIPE';
  const x = g.x + g.w - widthOf(label, 'sansBold', size, 0.18) - 46 * g.u;
  const y = baseline - capHeight('sansBold', size) / 2;
  const end = g.x + g.w;
  const arrow = `M${end - 34 * g.u} ${y}H${end - 2 * g.u}M${end - 13 * g.u} ${y - 10 * g.u}L${end - 2 * g.u} ${y}L${end - 13 * g.u} ${y + 10 * g.u}`;
  return [
    { paths: [{ d: pathFor(label, 'sansBold', size, 0.18, x, baseline), fill: ink }], anim: fade(0.9) },
    { paths: [{ d: arrow, stroke: ink, width: 2.6 * g.u }], anim: fade(0.9) },
  ];
}

// kicker, headline and body as one column
function column(spec, t, theme, g, { ink, muted, accent, x = g.x, width = g.w, max, min, maxLines = 5, maxHeight, emFill = accent, align = 'left' }) {
  const parts = [];
  if (spec.kicker) {
    const block = t.kicker(spec.kicker, width);
    parts.push({ height: block.height, gap: 52 * g.u, build: (y) => lines(block, { x, top: y, fill: accent, align }, rise(0.04, g, 14)) });
  }
  if (spec.headline) {
    const block = t.display(spec.headline, max, min, width, maxLines, maxHeight);
    parts.push({ height: block.height, gap: block.size * 0.24 + 40 * g.u, build: (y) => lines(block, { x, top: y, fill: ink, emFill, align }, mask(0.12)) });
  }
  if (spec.body) {
    const block = t.body(spec.body, 42, Math.min(width, 800 * g.u));
    parts.push({ height: block.height, gap: 0, build: (y, start) => lines(block, { x, top: y, fill: muted, emFill: ink, align }, rise(start + 0.28, g)) });
  }
  return parts;
}

const build = {
  cover(spec, t, theme, g, c) {
    const parts = column(spec, t, theme, g, { ...c, max: g.wide ? 168 : 196, min: 76, maxLines: g.wide ? 3 : 5, maxHeight: (g.bottom - g.top) * 0.7, width: g.wide ? g.w * 0.82 : g.w });
    return place(parts, g.top, g.bottom - (c.count > 1 ? 80 * g.u : 0), g.tall ? 0.5 : 0.72);
  },

  statement(spec, t, theme, g, c) {
    const width = g.wide ? g.w * 0.8 : g.w;
    const parts = column(spec, t, theme, g, { ...c, width, max: g.wide ? 188 : 150, min: 58, maxLines: g.wide ? 4 : 6, maxHeight: (g.bottom - g.top) * 0.7 });
    return place(parts, g.top, g.bottom, 0.42);
  },

  number(spec, t, theme, g, c) {
    const figure = clean(spec.number);
    if (!figure) throw new Error('The "number" layout needs a number, like "73%" or "3x".');
    const block = fit(figure, { face: t.grotesk ? 'grotesk' : 'serif', max: (g.wide ? 420 : 540) * g.u, min: 160 * g.u, width: g.w, lines: 1, tracking: -0.02 });
    const parts = [{ height: block.height, gap: 72 * g.u, build: (y) => lines(block, { x: g.x, top: y, fill: c.accent }, mask(0.08)) }];
    if (spec.kicker) {
      const kicker = t.kicker(spec.kicker);
      parts.unshift({ height: kicker.height, gap: 56 * g.u, build: (y) => lines(kicker, { x: g.x, top: y, fill: c.muted }, rise(0.02, g, 12)) });
    }
    if (spec.headline) {
      const headline = t.display(spec.headline, 104, 50, g.wide ? g.w * 0.7 : g.w * 0.94, 4);
      parts.push({ height: headline.height, gap: headline.size * 0.24 + 36 * g.u, build: (y) => lines(headline, { x: g.x, top: y, fill: c.ink, emFill: c.accent }, mask(0.34)) });
    }
    if (spec.body) {
      const body = t.body(spec.body, 40);
      parts.push({ height: body.height, gap: 0, build: (y, start) => lines(body, { x: g.x, top: y, fill: c.muted, emFill: c.ink }, rise(start + 0.26, g)) });
    }
    return place(parts, g.top, g.bottom, 0.4);
  },

  list(spec, t, theme, g, c) {
    const items = (spec.items || []).map(clean).filter(Boolean);
    if (!items.length) throw new Error('The "list" layout needs items.');
    const indent = 96 * g.u;
    const width = g.wide ? g.w * 0.76 : g.w;
    const parts = column({ kicker: spec.kicker, headline: spec.headline }, t, theme, g, { ...c, width, max: 144, min: 60, maxLines: 3 });
    if (parts.length) parts.at(-1).gap += 36 * g.u;
    let size = g.wide ? 42 : 52;
    let blocks;
    // Prefer every item on one line, as long as that does not make the type small.
    for (let trial = size; trial >= size * 0.86; trial -= 2) {
      if (items.every((item) => t.body(item, trial, width - indent, 3).lines.length === 1)) { size = trial; break; }
    }
    for (;;) {
      blocks = items.map((item) => t.body(item, size, width - indent, 3));
      const tall = blocks.reduce((sum, b) => sum + b.height + 52 * g.u, parts.reduce((s, p) => s + p.height + p.gap, 0));
      if (tall <= g.bottom - g.top || size <= 30) {
        if (tall > (g.bottom - g.top) * 1.02) throw new Error('This list is too long for one frame. Use fewer or shorter items.');
        break;
      }
      size -= 2;
    }
    const free = g.bottom - g.top - parts.reduce((s, p) => s + p.height + p.gap, 0) - blocks.reduce((s, b) => s + b.height, 0);
    const pad = Math.max(24 * g.u, Math.min((g.tall ? 70 : 58) * g.u, free / (blocks.length * 2.3)));
    const first = spec.headline ? 0.55 : 0.1;
    blocks.forEach((block, i) => {
      const at = first + i * 0.42;
      parts.push({
        height: block.height + pad * 2,
        gap: 0,
        build: (y) => {
          const label = String(i + 1).padStart(2, '0');
          const labelSize = 30 * g.u;
          return [
            rect(g.x, y, width, Math.max(1.5, 1.6 * g.u), c.ink, fade(at - 0.08), { opacity: 0.18 }),
            { paths: [{ d: pathFor(label, 'sansBold', labelSize, 0.06, g.x, y + pad + capHeight('sansBold', labelSize) + (block.cap - capHeight('sansBold', labelSize)) / 2), fill: c.accent }], anim: rise(at, g, 16) },
            ...lines(block, { x: g.x + indent, top: y + pad, fill: c.ink, emFill: c.accent }, rise(at, g, 16)),
          ];
        },
      });
    });
    return place(parts, g.top, g.bottom, 0.42);
  },

  quote(spec, t, theme, g, c) {
    if (!spec.headline) throw new Error('The "quote" layout needs the quote in "headline".');
    const width = g.wide ? g.w * 0.78 : g.w;
    const block = fit(spec.headline, { face: 'serifItalic', emFace: 'serif', max: 124 * g.k, min: 52 * g.u, width, lines: 6, height: (g.bottom - g.top) * 0.66, leading: 1.1, tracking: -0.004, pairs: true });
    const markSize = 340 * g.u;
    const markHeight = 120 * g.u;
    const parts = [
      { height: markHeight, gap: 40 * g.u, build: (y) => [{ paths: [{ d: pathFor('“', 'serif', markSize, 0, g.x - 8 * g.u, y + markSize * 0.7), fill: c.accent }], anim: fade(0) }] },
      { height: block.height, gap: 72 * g.u, build: (y) => lines(block, { x: g.x, top: y, fill: c.ink, emFill: c.accent }, mask(0.14)) },
    ];
    if (spec.attribution) {
      const name = t.body(spec.attribution, 34, width - 96 * g.u, 2);
      parts.push({
        height: name.height,
        gap: 0,
        build: (y, start) => [
          rect(g.x, y + name.cap / 2 - 1.5 * g.u, 64 * g.u, 3 * g.u, c.accent, fade(start + 0.25)),
          ...lines(name, { x: g.x + 92 * g.u, top: y, fill: c.muted, emFill: c.ink }, rise(start + 0.25, g, 14)),
        ],
      });
    }
    return place(parts, g.top, g.bottom, 0.4);
  },

  end(spec, t, theme, g, c) {
    const width = g.wide ? g.w * 0.8 : g.w;
    const parts = column({ kicker: spec.kicker, headline: spec.headline, body: spec.body }, t, theme, g, { ...c, width, max: 168, min: 68, maxLines: 4 });
    const handle = clean(spec.attribution || c.handle);
    if (handle) {
      if (parts.length) parts.at(-1).gap = 84 * g.u;
      const block = fit(handle, { face: 'sansBold', max: 46 * g.u, min: 30 * g.u, width: width - 100 * g.u, lines: 1 });
      parts.push({
        height: block.height + 56 * g.u,
        gap: 0,
        build: (y, start) => [
          rect(g.x, y, width, Math.max(1.5, 2 * g.u), c.ink, fade(start + 0.2), { opacity: 0.2 }),
          ...lines(block, { x: g.x, top: y + 56 * g.u, fill: c.accent }, rise(start + 0.3, g, 14)),
        ],
      });
    }
    return place(parts, g.top, g.bottom, 0.46);
  },
};

/**
 * One scene or slide.
 * Returns { elements, window, scrim }: window is where the person's photo or footage shows.
 */
export function compose(spec, base, size, { index = 0, count = 1, handle, series, media } = {}) {
  const g = grid(size.width, size.height);
  const theme = spec.flood && !media ? flood(base) : base;
  const layout = spec.layout || (media === 'video' ? 'footage' : media === 'image' ? 'photo' : spec.items?.length ? 'list' : spec.number ? 'number' : 'statement');
  if ((layout === 'photo' || layout === 'footage') && !media) throw new Error(`The "${layout}" layout needs a photo or video (media_id).`);
  if (media && layout !== 'photo' && layout !== 'footage') throw new Error(`A photo or video can only go in the "photo" or "footage" layout, not "${layout}".`);
  const t = type(theme, g);
  const colours = { ink: theme.ink, muted: theme.muted, accent: theme.accent, handle, count };
  const full = { x: 0, y: 0, w: g.width, h: g.height };

  if (layout === 'footage' || (layout === 'photo' && spec.bleed)) {
    // Text sits on the picture: light type, with the brand accent only where it stays readable on dark.
    const accent = contrast(theme.accent, '#101010') >= 6 ? theme.accent : '#FFDB7A';
    const light = { ...colours, ink: LIGHT, muted: '#DDD9D0', accent };
    const elements = [];
    if (layout === 'footage') {
      if (spec.headline || spec.kicker) {
        // A printed label at the top, cleared away once it has been read.
        const pad = 40 * g.u;
        const width = (g.wide ? g.w * 0.55 : g.w) - pad * 2;
        const inside = column({ kicker: spec.kicker, headline: spec.headline }, t, theme, g, { ...colours, x: g.x + pad, width, max: 92, min: 48, maxLines: 3 });
        const height = inside.reduce((s, p) => s + p.height + p.gap, 0) - (inside.at(-1)?.gap || 0);
        const top = g.head;
        const plate = [rect(g.x, top, width + pad * 2, height + pad * 2.3, theme.background, fade(0))];
        const text = place(inside, top + pad * 1.1, top + pad * 1.1 + height, 0);
        elements.push(...[...plate, ...text].map((e) => ({ ...e, until: spec.title_seconds ?? 3.5 })));
      }
      return { layout, elements, window: full, shade: false };
    }
    const parts = column(spec, t, theme, g, { ...light, max: 120, min: 52, maxLines: 4, maxHeight: (g.bottom - g.top) * 0.45 });
    const low = g.bottom - (count > 1 && index < count - 1 ? 84 * g.u : 0);
    elements.push(...runningHead(g, LIGHT, '#DDD9D0', { handle, series, index, count }, false), ...place(parts, g.top, low, 1));
    if (count > 1 && index < count - 1) elements.push(...swipe(g, LIGHT));
    return { layout, elements, window: full, shade: true };
  }

  const head = runningHead(g, theme.ink, theme.muted, { handle: layout === 'end' ? '' : handle, series, index, count });
  const tail = count > 1 && index < count - 1 ? swipe(g, theme.ink) : [];

  if (layout === 'photo') {
    const area = tail.length ? g.bottom - 84 * g.u : g.bottom;
    const textWidth = g.wide ? g.width * 0.42 - g.side : g.w;
    const parts = column(spec, t, theme, g, { ...colours, width: textWidth, max: 92, min: 46, maxLines: g.wide ? 4 : 3 });
    const height = parts.reduce((s, p) => s + p.height + p.gap, 0) - (parts.at(-1)?.gap || 0);
    if (g.wide) {
      return { layout, elements: [...head.filter((e) => !e.rect), ...place(parts, g.top, area, 0.5), ...tail], window: { x: g.width * 0.5, y: 0, w: g.width * 0.5, h: g.height }, shade: false };
    }
    const y = g.head + 96 * g.u;
    const h = Math.round((parts.length ? area - height - 64 * g.u : area) - y);
    if (h < g.height * 0.28) throw new Error('There is too much text under this photo. Shorten it, or set bleed to put the text on the picture.');
    const elements = [...head, ...place(parts, y + h + 64 * g.u, area, 0), ...tail];
    return { layout, elements, window: { x: g.x, y, w: g.w, h }, shade: false };
  }

  if (!build[layout]) throw new Error(`Unknown layout "${layout}".`);
  if (['cover', 'statement', 'end'].includes(layout) && !spec.headline) throw new Error(`The "${layout}" layout needs a headline.`);
  return { layout, elements: [...head, ...build[layout](spec, t, theme, g, colours), ...tail], window: null, shade: false, background: theme.background };
}

// Speech captions: a few words at a time on a dark plate, the spoken word picked out.
export function captionChunks(spoken) {
  const chunks = [];
  let chunk = [];
  const flush = () => { if (chunk.length) chunks.push({ from: chunk[0].start, to: chunk.at(-1).end, words: chunk }); chunk = []; };
  for (const word of spoken) {
    const text = clean(word.word).replace(/\*/g, '');
    if (!text) continue;
    const length = chunk.reduce((n, w) => n + w.word.length + 1, 0) + text.length;
    if (chunk.length && (word.start - chunk.at(-1).end > 0.6 || chunk.length >= 7 || length > 38)) flush();
    chunk.push({ start: word.start, end: word.end, word: text });
    // Break where a person would: at the end of a sentence, or at a comma once there is enough to read.
    if (/[.!?]$/.test(text) || (/[,;:]$/.test(text) && length > 16)) flush();
  }
  flush();
  // Hold each caption until the next one, so they do not flicker in short pauses.
  chunks.forEach((c, i) => {
    const next = chunks[i + 1];
    c.to = next && next.from - c.to < 0.5 ? next.from : c.to + 0.25;
  });
  return chunks;
}

export function captionElements(chunk, time, theme, size) {
  const g = grid(size.width, size.height);
  const accent = contrast(theme.accent, '#101010') >= 6 ? theme.accent : '#FFDB7A';
  const active = chunk.words.reduce((found, w, i) => (time >= w.start - 0.02 ? i : found), 0);
  const paragraph = [chunk.words.map((w, i) => [{ text: w.word, em: i === active }])];
  const block = fit(paragraph, { face: 'sansBold', emFace: 'sansBold', max: 58 * g.u, min: 36 * g.u, width: g.w * (g.wide ? 0.62 : 0.86), lines: 2, leading: 1.32, tracking: -0.012 });
  const centre = g.height * (g.tall ? 0.69 : g.wide ? 0.85 : 0.79);
  const top = centre - block.height / 2;
  const padX = 34 * g.u;
  const padY = 26 * g.u;
  const x = g.width / 2;
  return [
    { rect: { x: x - block.width / 2 - padX, y: top - padY, w: block.width + padX * 2, h: block.height + padY * 2 + 8 * g.u, fill: '#0E0E0C', opacity: 0.82, r: 20 * g.u }, static: true },
    ...setBlock(block, { x, top, align: 'centre', fill: LIGHT, emFill: accent }).map((line) => ({ paths: line.paths, static: true })),
  ];
}

// Seconds a viewer needs: time to take it in, plus the entrance.
export function readingSeconds(spec) {
  const text = [spec.kicker, spec.headline, spec.body, spec.number, spec.attribution, ...(spec.items || [])].filter(Boolean).join(' ');
  const count = text.split(/\s+/).filter(Boolean).length;
  const extra = (spec.items?.length || 0) * 0.4;
  return Math.round(Math.min(9, Math.max(2.6, 1.4 + count * 0.27 + extra)) * 10) / 10;
}
