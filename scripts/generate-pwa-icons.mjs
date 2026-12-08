// Writes the PWA icons with no native dependencies: a tiny RGBA canvas and a
// minimal PNG encoder on top of node:zlib. Run with `node scripts/generate-pwa-icons.mjs`.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

const outputDirectory = fileURLToPath(new URL('../public/icons/', import.meta.url));

const indigo = [0x1c, 0x2a, 0x5e, 255];
const saffron = [0xe8, 0xa3, 0x17, 255];
const cream = [0xf7, 0xf1, 0xe3, 255];

const supersampling = 4;

function drawIcon(size, maskable) {
  const scale = maskable ? 0.78 : 1;
  const pixels = new Uint8Array(size * size * 4);

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const color = averageSamples(x, y, size, maskable, scale);
      pixels.set(color, (y * size + x) * 4);
    }
  }
  return pixels;
}

function averageSamples(x, y, size, maskable, scale) {
  const sums = [0, 0, 0, 0];
  for (let sy = 0; sy < supersampling; sy += 1) {
    for (let sx = 0; sx < supersampling; sx += 1) {
      const u = (x + (sx + 0.5) / supersampling) / size;
      const v = (y + (sy + 0.5) / supersampling) / size;
      const color = colorAt(u, v, maskable, scale);
      for (let channel = 0; channel < 4; channel += 1) {
        sums[channel] += color[channel];
      }
    }
  }
  const samples = supersampling * supersampling;
  return sums.map((sum) => Math.round(sum / samples));
}

function colorAt(x, y, maskable, scale) {
  if (!isInsideField(x, y, maskable)) {
    return [indigo[0], indigo[1], indigo[2], 0];
  }
  if (isInsideCart(x, y, scale)) {
    return cream;
  }
  if (isInsideDiamond(x, y, 0.29 * scale)) {
    return saffron;
  }
  if (isInsideDiamond(x, y, 0.34 * scale)) {
    return cream;
  }
  return indigo;
}

function isInsideField(x, y, maskable) {
  if (maskable) {
    return true;
  }
  const radius = 0.2;
  const cornerX = x < radius ? radius : x > 1 - radius ? 1 - radius : x;
  const cornerY = y < radius ? radius : y > 1 - radius ? 1 - radius : y;
  return Math.hypot(x - cornerX, y - cornerY) <= radius;
}

function isInsideDiamond(x, y, half) {
  return Math.abs(x - 0.5) + Math.abs(y - 0.5) <= half;
}

function isInsideCart(x, y, scale) {
  const point = scaleAroundCenter(x, y, scale);
  return (
    isInsideBasket(point) ||
    isOnSegment(point, [0.26, 0.34], [0.36, 0.34], 0.018) ||
    isOnSegment(point, [0.36, 0.34], [0.4, 0.45], 0.018) ||
    Math.hypot(point[0] - 0.46, point[1] - 0.68) <= 0.045 ||
    Math.hypot(point[0] - 0.64, point[1] - 0.68) <= 0.045
  );
}

function scaleAroundCenter(x, y, scale) {
  return [0.5 + (x - 0.5) / scale, 0.5 + (y - 0.5) / scale];
}

function isInsideBasket([x, y]) {
  const corners = [
    [0.34, 0.42],
    [0.7, 0.42],
    [0.66, 0.62],
    [0.4, 0.62],
  ];
  let inside = false;
  for (let index = 0, previous = corners.length - 1; index < corners.length; previous = index++) {
    const [xi, yi] = corners[index];
    const [xp, yp] = corners[previous];
    if (yi > y !== yp > y && x < ((xp - xi) * (y - yi)) / (yp - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

function isOnSegment([x, y], [x1, y1], [x2, y2], halfWidth) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lengthSquared = dx * dx + dy * dy;
  const t = Math.max(0, Math.min(1, ((x - x1) * dx + (y - y1) * dy) / lengthSquared));
  return Math.hypot(x - (x1 + t * dx), y - (y1 + t * dy)) <= halfWidth;
}

function encodePng(size, pixels) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header[8] = 8;
  header[9] = 6;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    Buffer.from(pixels.buffer, y * stride, stride).copy(raw, y * (stride + 1) + 1);
  }

  return Buffer.concat([
    signature,
    pngChunk('IHDR', header),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

const crcTable = buildCrcTable();

function buildCrcTable() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let value = n;
    for (let bit = 0; bit < 8; bit += 1) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
    }
    table[n] = value >>> 0;
  }
  return table;
}

function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const checksum = Buffer.alloc(4);
  checksum.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, checksum]);
}

mkdirSync(outputDirectory, { recursive: true });
for (const [file, size, maskable] of [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['maskable-512.png', 512, true],
]) {
  writeFileSync(join(outputDirectory, file), encodePng(size, drawIcon(size, maskable)));
}
