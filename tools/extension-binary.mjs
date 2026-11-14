import {deflateSync, deflateRawSync} from 'node:zlib';
import {createHash, createPublicKey, sign} from 'node:crypto';

export const u32 = value => { const b = Buffer.alloc(4); b.writeUInt32LE(value); return b; };
export function crc32(data) {
  let crc = 0xffffffff;
  for (const byte of data) {
    crc ^= byte;
    for (let i = 0; i < 8; i++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function zip(files) {
  const local = [], central = []; let offset = 0;
  for (const [name, data] of files) {
    if (!/^[a-zA-Z0-9_./-]+$/.test(name) || name.includes('..') || name.startsWith('/')) throw new Error('Unsafe archive entry');
    const filename = Buffer.from(name), compressed = deflateRawSync(data), checksum = crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50); h.writeUInt16LE(20, 4);
    h.writeUInt16LE(0x800, 6); h.writeUInt16LE(8, 8); h.writeUInt16LE(33, 12);
    h.writeUInt32LE(checksum, 14); h.writeUInt32LE(compressed.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(filename.length, 26);
    local.push(h, filename, compressed);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6);
    c.writeUInt16LE(0x800, 8); c.writeUInt16LE(8, 10); c.writeUInt16LE(33, 14);
    c.writeUInt32LE(checksum, 16); c.writeUInt32LE(compressed.length, 20); c.writeUInt32LE(data.length, 24);
    c.writeUInt16LE(filename.length, 28); c.writeUInt32LE(offset, 42); central.push(c, filename);
    offset += h.length + filename.length + compressed.length;
  }
  const directory = Buffer.concat(central), end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(directory.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, directory, end]);
}
const varint = value => { const bytes = []; do { let b = value & 127; value >>>= 7; if (value) b |= 128; bytes.push(b); } while (value); return Buffer.from(bytes); };
const field = (id, bytes) => Buffer.concat([varint(id * 8 + 2), varint(bytes.length), bytes]);
export function crx3(archive, privateKey) {
  const publicKey = createPublicKey(privateKey).export({type: 'spki', format: 'der'});
  const signedData = field(1, createHash('sha256').update(publicKey).digest().subarray(0, 16));
  const payload = Buffer.concat([Buffer.from('CRX3 SignedData\0'), u32(signedData.length), signedData, archive]);
  // Matches Chromium crx_creator.cc: RSA_PKCS1_SHA256 (not PSS).
  const proof = Buffer.concat([field(1, publicKey), field(2, sign('RSA-SHA256', payload, privateKey))]);
  const header = Buffer.concat([field(2, proof), field(10000, signedData)]);
  return Buffer.concat([Buffer.from('Cr24'), u32(3), u32(header.length), header, archive]);
}
export function extensionId(publicKey) {
  return createHash('sha256').update(publicKey).digest('hex').slice(0, 32).replace(/[0-9a-f]/g, char => String.fromCharCode(97 + parseInt(char, 16)));
}
function chunk(name, data) {
  const type = Buffer.from(name), size = Buffer.alloc(4), crc = Buffer.alloc(4);
  size.writeUInt32BE(data.length); crc.writeUInt32BE(crc32(Buffer.concat([type, data])));
  return Buffer.concat([size, type, data, crc]);
}
export function icon(size) {
  const points = Array.from({length: 10}, (_, i) => {
    const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? .158 : .36;
    return [.5 + Math.cos(a) * r, .48 + Math.sin(a) * r];
  });
  const insideStar = (x, y) => {
    let inside = false;
    for (let i = 0, j = 9; i < 10; j = i++) {
      const [xi, yi] = points[i], [xj, yj] = points[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  };
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sum = [0, 0, 0, 0];
    for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
      const px = (x + (sx + .5) / 4) / size, py = (y + (sy + .5) / 4) / size;
      const dx = Math.max(Math.abs(px - .5) - .28, 0), dy = Math.max(Math.abs(py - .5) - .28, 0);
      if (Math.hypot(dx, dy) > .2) continue;
      const color = insideStar(px, py) ? [232, 219, 255] : [70 - py * 24, 56 - py * 21, 102 - py * 34];
      for (let i = 0; i < 3; i++) sum[i] += color[i]; sum[3] += 255;
    }
    const p = y * (1 + size * 4) + 1 + x * 4;
    for (let i = 0; i < 3; i++) raw[p + i] = sum[3] ? Math.round(sum[i] * 255 / sum[3]) : 0;
    raw[p + 3] = Math.round(sum[3] / 16);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137,80,78,71,13,10,26,10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
