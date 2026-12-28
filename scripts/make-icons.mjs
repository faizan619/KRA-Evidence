// npm run icons — draws the app icon (navy square, white tick over three bars)
// as PNGs for the phone home screen. No image library needed.
import { writeFileSync, mkdirSync } from "node:fs";
import { deflateSync } from "node:zlib";

const NAVY = [31, 56, 100];
const WHITE = [255, 255, 255];
const SKY = [125, 175, 235];

// Shapes in a 0..1 square. `pad` shrinks the art for maskable icons.
function shade(x, y, pad) {
  const s = 1 - pad * 2;
  const u = (x - pad) / s;
  const v = (y - pad) / s;
  // tick: two thick segments
  const seg = (ax, ay, bx, by, w) => {
    const dx = bx - ax, dy = by - ay;
    const t = Math.max(0, Math.min(1, ((u - ax) * dx + (v - ay) * dy) / (dx * dx + dy * dy)));
    return Math.hypot(u - (ax + t * dx), v - (ay + t * dy)) <= w;
  };
  if (seg(0.3, 0.42, 0.46, 0.58, 0.055) || seg(0.46, 0.58, 0.8, 0.22, 0.055)) return WHITE;
  // three bars
  const bars = [[0.2, 0.62], [0.38, 0.48], [0.56, 0.34]];
  for (const [bx, top] of bars) if (u >= bx && u <= bx + 0.12 && v >= top && v <= 0.8) return SKY;
  return null;
}

function png(size, { pad = 0.08, rounded = true } = {}) {
  const samples = 3; // anti-aliasing
  const raw = Buffer.alloc((size * 4 + 1) * size);
  const radius = rounded ? 0.22 : 0;
  for (let py = 0; py < size; py++) {
    raw[py * (size * 4 + 1)] = 0;
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < samples; sy++) for (let sx = 0; sx < samples; sx++) {
        const x = (px + (sx + 0.5) / samples) / size;
        const y = (py + (sy + 0.5) / samples) / size;
        // rounded square mask
        const cx = Math.min(Math.max(x, radius), 1 - radius);
        const cy = Math.min(Math.max(y, radius), 1 - radius);
        if (radius && Math.hypot(x - cx, y - cy) > radius) continue;
        const c = shade(x, y, pad) ?? NAVY;
        r += c[0]; g += c[1]; b += c[2]; a += 255;
      }
      const n = samples * samples;
      const o = py * (size * 4 + 1) + 1 + px * 4;
      const cover = a / 255;
      raw[o] = cover ? Math.round(r / cover) : 0;
      raw[o + 1] = cover ? Math.round(g / cover) : 0;
      raw[o + 2] = cover ? Math.round(b / cover) : 0;
      raw[o + 3] = Math.round(a / n);
    }
  }
  const chunk = (type, data) => {
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
    const body = Buffer.concat([Buffer.from(type), data]);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}

const CRC = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
function crc32(buf) { let c = -1; for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8); return c ^ -1; }

mkdirSync("public/icons", { recursive: true });
writeFileSync("public/icons/icon-192.png", png(192));
writeFileSync("public/icons/icon-512.png", png(512));
writeFileSync("public/icons/maskable-512.png", png(512, { pad: 0.18, rounded: false }));
writeFileSync("src/app/apple-icon.png", png(180, { pad: 0.12, rounded: false }));
writeFileSync("src/app/icon.png", png(64));
console.log("✓ Icons written");
