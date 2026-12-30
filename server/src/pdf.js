// JPEG slides into one PDF, one picture per page, for LinkedIn's swipeable document posts.
// A JPEG goes into a PDF as it is (DCTDecode), so nothing is re-encoded and no library is needed.

// 1080 px becomes a 518 pt page, which keeps the picture at 150 dpi.
const POINTS_PER_PIXEL = 72 / 150;

// Size, colour channels and which way up a phone held the camera.
export function jpegInfo(buffer) {
  if (!(buffer[0] === 0xff && buffer[1] === 0xd8)) throw new Error('A document post takes JPEG pictures only.');
  let orientation = 1;
  let i = 2;
  while (i + 4 <= buffer.length) {
    if (buffer[i] !== 0xff) { i++; continue; }
    const marker = buffer[i + 1];
    if (marker === 0xff) { i++; continue; }
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) { i += 2; continue; }
    const length = buffer.readUInt16BE(i + 2);
    if (marker === 0xe1 && buffer.toString('latin1', i + 4, i + 10) === 'Exif\0\0') orientation = exifOrientation(buffer.subarray(i + 10, i + 2 + length)) || orientation;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker) && i + 10 <= buffer.length) {
      return { bits: buffer[i + 4], height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7), channels: buffer[i + 9], orientation };
    }
    i += 2 + length;
  }
  throw new Error('One of the pictures is damaged and cannot go into the document.');
}

function exifOrientation(tiff) {
  if (tiff.length < 14) return null;
  const little = tiff.toString('latin1', 0, 2) === 'II';
  const u16 = (at) => (little ? tiff.readUInt16LE(at) : tiff.readUInt16BE(at));
  const u32 = (at) => (little ? tiff.readUInt32LE(at) : tiff.readUInt32BE(at));
  const start = u32(4);
  if (start + 2 > tiff.length) return null;
  for (let n = 0, count = u16(start); n < count; n++) {
    const entry = start + 2 + n * 12;
    if (entry + 12 > tiff.length) return null;
    if (u16(entry) === 0x0112) return u16(entry + 8);
  }
  return null;
}

// Where the picture sits on its page: [a b c d e f], turned the way the camera meant.
function placement(orientation, w, h) {
  if (orientation === 3) return [-w, 0, 0, -h, w, h];
  if (orientation === 6) return [0, -h, w, 0, 0, h];
  if (orientation === 8) return [0, h, -w, 0, w, 0];
  return [w, 0, 0, h, 0, 0];
}

export function jpegsToPdf(pictures) {
  const pages = pictures.map((data) => ({ data, ...jpegInfo(data) }));
  if (!pages.length) throw new Error('A document post needs pictures.');
  if (pages.some((p) => p.channels !== 1 && p.channels !== 3)) throw new Error('A picture uses print colours (CMYK). Save it as a normal JPEG first.');

  // Objects 1 and 2 are the catalogue and the page list; each page then takes three.
  const chunks = [];
  const offsets = [];
  let length = 0;
  const put = (part) => {
    const bytes = Buffer.isBuffer(part) ? part : Buffer.from(part, 'latin1');
    chunks.push(bytes);
    length += bytes.length;
  };
  const object = (number, dictionary, stream) => {
    offsets[number] = length;
    put(`${number} 0 obj\n${dictionary}\n`);
    if (stream) {
      put('stream\n');
      put(stream);
      put('\nendstream\n');
    }
    put('endobj\n');
  };

  // The second line marks the file as binary.
  put('%PDF-1.4\n%\xe2\xe3\xcf\xd3\n');
  object(1, '<< /Type /Catalog /Pages 2 0 R >>');
  object(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(' ')}] >>`);
  pages.forEach((page, i) => {
    const [pageId, drawId, imageId] = [3 + i * 3, 4 + i * 3, 5 + i * 3];
    const sideways = page.orientation === 6 || page.orientation === 8;
    const round = (n) => Math.round(n * 100) / 100;
    const w = round((sideways ? page.height : page.width) * POINTS_PER_PIXEL);
    const h = round((sideways ? page.width : page.height) * POINTS_PER_PIXEL);
    const draw = `q ${placement(page.orientation, w, h).join(' ')} cm /Im Do Q`;
    object(pageId, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im ${imageId} 0 R >> >> /Contents ${drawId} 0 R >>`);
    object(drawId, `<< /Length ${draw.length} >>`, draw);
    object(imageId, `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /Device${page.channels === 1 ? 'Gray' : 'RGB'} /BitsPerComponent ${page.bits} /Filter /DCTDecode /Length ${page.data.length} >>`, page.data);
  });

  const table = length;
  const count = 3 + pages.length * 3;
  put(`xref\n0 ${count}\n0000000000 65535 f \n`);
  for (let n = 1; n < count; n++) put(`${String(offsets[n]).padStart(10, '0')} 00000 n \n`);
  put(`trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${table}\n%%EOF\n`);
  return Buffer.concat(chunks);
}
