// Generates Paisa app icons (pure Node, no dependencies).
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

const OUT = path.join(__dirname, "..", "assets");

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function png(width, height, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((width * 4 + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (width * 4 + 1)] = 0;
    rgba.copy(raw, y * (width * 4 + 1) + 1, y * width * 4, (y + 1) * width * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

const GLYPH = [
  "1111110",
  "1100011",
  "1100011",
  "1100011",
  "1111110",
  "1100000",
  "1100000",
  "1100000",
];

function render(size, { padded = false } = {}) {
  const buf = Buffer.alloc(size * size * 4);
  const pad = padded ? Math.round(size * 0.12) : 0;
  const box = size - pad * 2;
  const radius = box * 0.235;
  const bg = [18, 59, 46];
  const glyphColor = [246, 241, 228];
  const accent = [217, 161, 91];

  const cell = Math.floor(Math.min((box * 0.56) / 7, (box * 0.62) / 8));
  const gw = cell * 7;
  const gh = cell * 8;
  const gx = pad + Math.round((box - gw) / 2);
  const gy = pad + Math.round((box - gh) / 2);
  // small accent dot at the lower-right, like a full stop
  const dotR = cell * 0.36;
  const dotCx = gx + gw + Math.round(cell * 0.72);
  const dotCy = gy + gh - Math.round(cell * 0.5);

  const insideRounded = (x, y) => {
    const left = pad + radius, right = pad + box - radius;
    const top = pad + radius, bottom = pad + box - radius;
    if (x >= left && x <= right) return y >= pad && y <= pad + box;
    if (y >= top && y <= bottom) return x >= pad && x <= pad + box;
    const cx = x < left ? left : right;
    const cy = y < top ? top : bottom;
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius ** 2;
  };

  const S = 3; // supersampling
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let bgHits = 0, glyphHits = 0, dotHits = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const px = x + (sx + 0.5) / S;
          const py = y + (sy + 0.5) / S;
          if (!insideRounded(px, py)) continue;
          bgHits++;
          if (px >= gx && px < gx + gw && py >= gy && py < gy + gh) {
            const col = Math.floor((px - gx) / cell);
            const row = Math.floor((py - gy) / cell);
            if (GLYPH[row] && GLYPH[row][col] === "1") glyphHits++;
          }
          if ((px - dotCx) ** 2 + (py - dotCy) ** 2 <= dotR ** 2) dotHits++;
        }
      }
      const total = S * S;
      const bgA = bgHits / total;
      let r = 0, g = 0, b = 0, a = bgA;
      if (bgA > 0) {
        r = bg[0]; g = bg[1]; b = bg[2];
        const glyphA = glyphHits / total;
        const dotA = dotHits / total;
        if (glyphA > 0) {
          const t = Math.min(1, glyphA / bgA);
          r = r * (1 - t) + glyphColor[0] * t;
          g = g * (1 - t) + glyphColor[1] * t;
          b = b * (1 - t) + glyphColor[2] * t;
        }
        if (dotA > 0) {
          const t = Math.min(1, dotA / bgA);
          r = r * (1 - t) + accent[0] * t;
          g = g * (1 - t) + accent[1] * t;
          b = b * (1 - t) + accent[2] * t;
        }
      }
      const i = (y * size + x) * 4;
      buf[i] = Math.round(r);
      buf[i + 1] = Math.round(g);
      buf[i + 2] = Math.round(b);
      buf[i + 3] = Math.round(a * 255);
    }
  }
  return png(size, size, buf);
}

fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(path.join(OUT, "icon-192.png"), render(192));
fs.writeFileSync(path.join(OUT, "icon-512.png"), render(512));
fs.writeFileSync(path.join(OUT, "icon-512-maskable.png"), render(512, { padded: true }));
console.log("Icons written to assets/");
