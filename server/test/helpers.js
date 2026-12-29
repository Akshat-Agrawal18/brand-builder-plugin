import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const box = (type, ...parts) => {
  const body = Buffer.concat(parts);
  const head = Buffer.alloc(8);
  head.writeUInt32BE(8 + body.length, 0);
  head.write(type, 4, 'latin1');
  return Buffer.concat([head, body]);
};
const u32 = (...values) => Buffer.concat(values.map((v) => { const b = Buffer.alloc(4); b.writeUInt32BE(v >>> 0); return b; }));

// Smallest files the server will recognise: a square JPEG and a 10 second upright MP4.
export const jpeg = () => Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x38, 0x04, 0x38, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9]);
export function mp4({ width = 1080, height = 1920, seconds = 10 } = {}) {
  const mvhd = box('mvhd', u32(0, 0, 0, 1000, seconds * 1000), Buffer.alloc(80));
  const tkhd = box('tkhd', u32(0, 0, 0, 1, 0, seconds * 1000, 0, 0), Buffer.alloc(8), u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000), u32(width * 65536, height * 65536));
  return Buffer.concat([box('ftyp', Buffer.from('isom'), u32(0)), box('moov', mvhd, box('trak', tkhd))]);
}

export const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bb-test-'));

// A pretend browser: keeps cookies and follows redirects by hand.
export function browser(base, publicUrl) {
  let cookie = '';
  const local = (url) => (url.startsWith(publicUrl) ? base + url.slice(publicUrl.length) : url.startsWith('/') ? base + url : url);
  async function go(url, options = {}) {
    const target = local(url);
    // The cookie only ever goes to the server under test, never to the stand-in platforms.
    const own = target.startsWith(`${base}/`) && !/^\/(www\.|threads\.com|x\.com|accounts\.google\.com)/.test(new URL(target).pathname);
    const res = await fetch(target, { redirect: 'manual', ...options, headers: { ...(cookie && own ? { Cookie: cookie } : {}), ...options.headers } });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return res;
  }
  async function follow(url, options) {
    let res = await go(url, options);
    let current = url;
    for (let i = 0; i < 8 && res.status >= 300 && res.status < 400; i++) {
      current = new URL(res.headers.get('location'), local(current)).href;
      // Stop when the redirect goes back to the AI app.
      if (!current.startsWith(base) && !current.startsWith(publicUrl) && !/^http:\/\/127\.0\.0\.1:\d+\/[a-z]/.test(current)) break;
      res = await go(current);
    }
    return { res, url: current, text: await res.text() };
  }
  const post = (url, fields, extra = {}) => go(url, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...extra }, body: new URLSearchParams(fields).toString() });
  return { go, follow, post, get cookie() { return cookie; }, set cookie(v) { cookie = v; } };
}

export const csrfOf = (html) => html.match(/name="csrf" value="([^"]+)"/)[1];
