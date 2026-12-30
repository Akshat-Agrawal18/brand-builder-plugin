import fs from 'node:fs';
import { Resvg, initWasm } from '@resvg/resvg-wasm';
import { asset } from './ffmpeg.js';

let ready;
export const prepare = () => (ready ??= initWasm(fs.readFileSync(asset('resvg.wasm'))));

const clamp = (v) => Math.min(1, Math.max(0, v));
const outQuint = (p) => 1 - (1 - p) ** 5;
const outCubic = (p) => 1 - (1 - p) ** 3;
const n = (v) => Math.round(v * 100) / 100;
export const EXIT = 0.24;

/**
 * The graphics of one moment as SVG.
 * background: colour to paint, or null to leave the frame clear so a picture shows through.
 */
export function svgAt(scene, time, { width, height, background, duration, leaving, progress }) {
  // A slow push of everything that is not pinned in place.
  const push = scene.push || 1;
  const moved = (shape) => (push === 1 ? shape : `<g transform="translate(${n(width / 2)} ${n(height * 0.46)}) scale(${push.toFixed(5)}) translate(${n(-width / 2)} ${n(-height * 0.46)})">${shape}</g>`);
  const unit = Math.min(width, height) / 1080;
  const defs = [];
  const body = [];
  if (background) body.push(`<rect width="${width}" height="${height}" fill="${background}"/>`);
  if (scene.shade) {
    defs.push('<linearGradient id="shade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0.42"/><stop offset="0.16" stop-color="#000" stop-opacity="0"/><stop offset="0.4" stop-color="#000" stop-opacity="0"/><stop offset="0.72" stop-color="#000" stop-opacity="0.66"/><stop offset="1" stop-color="#000" stop-opacity="0.86"/></linearGradient>');
    body.push(`<rect width="${width}" height="${height}" fill="url(#shade)"/>`);
  }
  const out = leaving ? clamp((time - (duration - EXIT)) / EXIT) : 0;

  scene.elements.forEach((item, i) => {
    const element = item.live ? { ...item, ...item.live(time) } : item;
    let opacity = 1;
    let dy = 0;
    let entering = false;
    const anim = element.anim;
    let scale = 1;
    if (anim && !element.static) {
      const p = clamp((time - anim.at) / anim.dur);
      if (p <= 0) return;
      entering = p < 1;
      if (anim.kind === 'pop') {
        opacity = clamp(p * 3);
        scale = 1 + 0.45 * (1 - outQuint(p));
      } else if (anim.kind === 'mask') dy = (1 - outQuint(p)) * anim.dist;
      else {
        opacity = outCubic(p);
        if (anim.kind === 'rise') dy = (1 - outQuint(p)) * anim.dist;
      }
    }
    if (element.until !== undefined) opacity *= 1 - outCubic(clamp((time - element.until) / 0.35));
    if (out && !element.static) {
      opacity *= 1 - out * out;
      dy -= out * out * 16 * unit;
    }
    if (opacity <= 0.004) return;

    let shape = '';
    if (element.progress && !progress) return;
    if (!element.rect && !element.paths?.length) return;
    if (element.rect) {
      const r = element.progress ? { ...element.rect, w: element.rect.w * clamp((progress.from + time) / progress.total) } : element.rect;
      shape = `<rect x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}" rx="${n(r.r || 0)}" fill="${r.fill}" fill-opacity="${r.opacity ?? 1}"/>`;
    } else {
      shape = element.paths
        .map((path) =>
          path.stroke
            ? `<path d="${path.d}" fill="none" stroke="${path.stroke}" stroke-width="${n(path.width)}" stroke-linecap="round" stroke-linejoin="round"/>`
            : `<path d="${path.d}" fill="${path.fill}"/>`,
        )
        .join('');
    }
    if (dy || opacity < 1) shape = `<g transform="translate(0 ${n(dy)})" opacity="${n(opacity)}">${shape}</g>`;
    if (scale !== 1) shape = `<g transform="translate(${n(anim.cx)} ${n(anim.cy)}) scale(${scale.toFixed(4)}) translate(${n(-anim.cx)} ${n(-anim.cy)})">${shape}</g>`;
    if (element.clip && entering) {
      const c = element.clip;
      defs.push(`<clipPath id="c${i}"><rect x="${n(c.x)}" y="${n(c.y)}" width="${n(c.w)}" height="${n(c.h)}"/></clipPath>`);
      shape = `<g clip-path="url(#c${i})">${shape}</g>`;
    }
    if (shape) body.push(element.pin ? shape : moved(shape));
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><defs>${defs.join('')}</defs>${body.join('')}</svg>`;
}

// Raw RGBA pixels, colour already multiplied by alpha.
export function rasterise(svg) {
  const renderer = new Resvg(svg);
  const image = renderer.render();
  const pixels = Buffer.from(image.pixels);
  image.free();
  renderer.free();
  return pixels;
}

// A copy of the frame with the progress line painted up to `share` of its length.
export function withBar(frame, width, rect, share) {
  const top = Math.max(0, Math.floor(rect.y) - 1);
  const height = Math.ceil(rect.h) + 3;
  const line = rasterise(`<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><rect x="${n(rect.x)}" y="${n(rect.y - top)}" width="${n(rect.w * clamp(share))}" height="${n(rect.h)}" rx="${n(rect.r || 0)}" fill="${rect.fill}" fill-opacity="${rect.opacity ?? 1}"/></svg>`);
  const out = Buffer.from(frame);
  const start = top * width * 4;
  // Both are premultiplied by alpha, so this is the ordinary "drawn over".
  for (let i = 0; i < line.length && start + i < out.length; i += 4) {
    const alpha = line[i + 3];
    if (!alpha) continue;
    for (let c = 0; c < 4; c++) out[start + i + c] = line[i + c] + Math.round((out[start + i + c] * (255 - alpha)) / 255);
  }
  return out;
}

// A fine, repeatable paper tooth for still images. Video leaves flat colour alone so it compresses cleanly.
export function grain(pixels, width, amount) {
  if (!amount) return pixels;
  let seed = 2463534242;
  for (let i = 0; i < pixels.length; i += 4) {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    const offset = (((seed >>> 8) % 1000) / 1000 - 0.5) * amount;
    if (pixels[i + 3] !== 255) continue;
    pixels[i] = Math.min(255, Math.max(0, pixels[i] + offset));
    pixels[i + 1] = Math.min(255, Math.max(0, pixels[i + 1] + offset));
    pixels[i + 2] = Math.min(255, Math.max(0, pixels[i + 2] + offset));
  }
  return pixels;
}
