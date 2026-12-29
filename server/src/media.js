import fs from 'node:fs';
import path from 'node:path';
import { randomId } from './store.js';
import { downloadPublic } from './net.js';

export const MAX_BYTES = 500 * 1024 * 1024;

// Only real photos, videos and sound files are accepted, decided by the first bytes, never the name.
// That also stops the media tools being used to push any other local file out to the internet.
export function inspect(buffer) {
  const head = buffer.subarray(0, 16).toString('latin1');
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return { kind: 'image', mime: 'image/jpeg', ext: 'jpg', ...jpegSize(buffer) };
  if (head.startsWith('\x89PNG\r\n\x1a\n') && buffer.length > 24) return { kind: 'image', mime: 'image/png', ext: 'png', width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20) };
  if (head.startsWith('ID3') || (buffer[0] === 0xff && [0xfb, 0xf3, 0xf2].includes(buffer[1]))) return { kind: 'audio', mime: 'audio/mpeg', ext: 'mp3' };
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WAVE') return { kind: 'audio', mime: 'audio/wav', ext: 'wav' };
  if (head.slice(4, 8) === 'ftyp' && /^M4[AB] /.test(head.slice(8, 12))) return { kind: 'audio', mime: 'audio/mp4', ext: 'm4a', ...mp4Info(buffer) };
  if (head.startsWith('GIF8')) return { kind: 'image', mime: 'image/gif', ext: 'gif', width: buffer.readUInt16LE(6), height: buffer.readUInt16LE(8) };
  if (head.slice(4, 8) === 'ftyp') {
    const brand = head.slice(8, 12);
    if (/^(heic|heix|mif1|avif)/.test(brand)) return null;
    const quicktime = brand === 'qt  ';
    return { kind: 'video', mime: quicktime ? 'video/quicktime' : 'video/mp4', ext: quicktime ? 'mov' : 'mp4', ...mp4Info(buffer) };
  }
  if (buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3) return { kind: 'video', mime: 'video/webm', ext: 'webm' };
  return null;
}

function jpegSize(buffer) {
  let i = 2;
  while (i + 9 < buffer.length) {
    if (buffer[i] !== 0xff) { i++; continue; }
    const marker = buffer[i + 1];
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { i += 2; continue; }
    i += 2 + buffer.readUInt16BE(i + 2);
  }
  return {};
}

// Reads duration and picture size from an MP4/MOV without extra software.
function mp4Info(buffer) {
  const info = {};
  const walk = (start, end) => {
    let offset = start;
    while (offset + 8 <= end) {
      let size = buffer.readUInt32BE(offset);
      let header = 8;
      const type = buffer.toString('latin1', offset + 4, offset + 8);
      if (size === 1 && offset + 16 <= end) { size = Number(buffer.readBigUInt64BE(offset + 8)); header = 16; }
      if (size === 0) size = end - offset;
      if (size < header || offset + size > end) return;
      const body = offset + header;
      if (type === 'moov' || type === 'trak') walk(body, offset + size);
      if (type === 'mvhd') {
        const long = buffer[body] === 1;
        const scale = buffer.readUInt32BE(body + (long ? 20 : 12));
        const length = long ? Number(buffer.readBigUInt64BE(body + 24)) : buffer.readUInt32BE(body + 16);
        if (scale) info.duration = length / scale;
      }
      if (type === 'tkhd') {
        const matrix = body + (buffer[body] === 1 ? 52 : 40);
        if (matrix + 44 <= offset + size) {
          let width = buffer.readUInt32BE(matrix + 36) / 65536;
          let height = buffer.readUInt32BE(matrix + 40) / 65536;
          if (buffer.readInt32BE(matrix) === 0) [width, height] = [height, width]; // phone video turned on its side
          if (width && height) Object.assign(info, { width, height });
        }
      }
      offset += size;
    }
  };
  walk(0, buffer.length);
  return info;
}

export function mediaService(config, store) {
  const dir = path.join(config.dataDir, 'media');
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const filePath = (id) => path.join(dir, id);

  function add(userId, buffer, name = 'upload') {
    if (buffer.length > MAX_BYTES) throw new Error('That file is over 500 MB.');
    const found = inspect(buffer);
    if (!found) throw new Error('Only JPEG, PNG or GIF photos, MP4, MOV or WebM videos, and MP3, WAV or M4A sound files can be added.');
    const { ext, ...details } = found;
    const id = randomId(9);
    const stem = path.basename(name).replace(/\.[^.]*$/, '').replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40) || 'media';
    const record = { id, userId, name: `${stem}.${ext}`, size: buffer.length, ...details, publicToken: randomId(24), createdAt: Date.now() };
    fs.writeFileSync(filePath(id), buffer, { mode: 0o600 });
    store.update((db) => { db.media[id] = record; });
    return record;
  }

  return {
    add,
    filePath,
    bytes: (record) => fs.promises.readFile(filePath(record.id)),
    publicUrl(record) {
      if (!config.publicUrl.startsWith('https://') && !config.testApiBase) throw new Error('This platform fetches media from a public https address, so the server has to be deployed online for it.');
      return `${config.publicUrl}/m/${record.publicToken}/${record.name}`;
    },
    async addFromUrl(userId, url) {
      const buffer = config.testApiBase && url.startsWith(config.testApiBase) ? Buffer.from(await (await fetch(url)).arrayBuffer()) : await downloadPublic(url, MAX_BYTES);
      return add(userId, buffer, new URL(url).pathname.split('/').pop());
    },
    // Local installs only: the AI app and the server are on the same computer.
    addFromPath(userId, file) {
      const stat = fs.statSync(file);
      if (!stat.isFile() || stat.size > MAX_BYTES) throw new Error('That is not a file under 500 MB.');
      return add(userId, fs.readFileSync(file), path.basename(file));
    },
    remove(id) {
      fs.rmSync(filePath(id), { force: true });
      store.update((db) => { delete db.media[id]; });
    },
  };
}
