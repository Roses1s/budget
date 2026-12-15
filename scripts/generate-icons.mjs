import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) {
      c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
    }
  }
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crcBuf]);
}

function encodePngRgb(width, height, rgbData) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB (strictly opaque, zero alpha channel!)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 3 + 1;
  const raw = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0; // filter None
    rgbData.copy(raw, y * stride + 1, y * width * 3, (y + 1) * width * 3);
  }

  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    chunk('IHDR', ihdr),
    chunk('IDAT', idat),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0, edge1, x) {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

function sdCircle(px, py, cx, cy, r) {
  return Math.hypot(px - cx, py - cy) - r;
}

function blend(bg, fg, alpha) {
  const a = clamp(alpha, 0, 1);
  return [bg[0] * (1 - a) + fg[0] * a, bg[1] * (1 - a) + fg[1] * a, bg[2] * (1 - a) + fg[2] * a];
}

function renderIcon(size, safeScale = 1.0) {
  const rgb = Buffer.alloc(size * size * 3);
  const aa = 1.5 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords in [-0.5, 0.5]
      const nx = (x + 0.5) / size - 0.5;
      const ny = (y + 0.5) / size - 0.5;

      // Calm deep slate-blue gradient background (fully opaque)
      const g = clamp((ny + 0.5) * 0.85 + (nx + 0.5) * 0.15, 0, 1);
      let col = [
        24 + (37 - 24) * g, // #18367a -> #2563eb
        58 + (99 - 58) * g,
        142 + (235 - 142) * g,
      ];

      // Subtle top-left soft glow
      const glow = 1 - smoothstep(0.0, 0.72, Math.hypot(nx + 0.25, ny + 0.3));
      col = blend(col, [96, 165, 250], glow * 0.18);

      // Scaled emblem coordinates (smaller for maskable safe-zone)
      const sx = nx / safeScale;
      const sy = ny / safeScale;

      // Minimalist Zen emblem:
      // 1) Soft translucent card / wallet body
      const cardDist = sdRoundedBox(sx, sy + 0.015, 0.27, 0.21, 0.065);
      const cardAlpha = 1 - smoothstep(-aa, aa, cardDist);
      col = blend(col, [255, 255, 255], cardAlpha * 0.16);

      // Card crisp white border ring
      const cardBorderDist = Math.abs(cardDist) - 0.012;
      const cardBorderAlpha = 1 - smoothstep(-aa, aa, cardBorderDist);
      col = blend(col, [255, 255, 255], cardBorderAlpha * 0.42);

      // 2) Two interlocking circles representing two people sharing one budget
      const leftCircle = sdCircle(sx, sy + 0.015, -0.075, 0, 0.115);
      const rightCircle = sdCircle(sx, sy + 0.015, 0.075, 0, 0.115);

      const leftAlpha = 1 - smoothstep(-aa, aa, leftCircle);
      const rightAlpha = 1 - smoothstep(-aa, aa, rightCircle);

      // Left circle: crisp white
      col = blend(col, [255, 255, 255], leftAlpha * 0.94);

      // Right circle: soft mint-emerald accent (#6ee7b7) symbolizing calm growth
      col = blend(col, [110, 231, 183], rightAlpha * 0.88);

      // Overlap lens: pure luminous white
      const overlapAlpha = leftAlpha * rightAlpha;
      col = blend(col, [255, 255, 255], overlapAlpha * 0.96);

      const idx = (y * size + x) * 3;
      rgb[idx] = Math.round(clamp(col[0], 0, 255));
      rgb[idx + 1] = Math.round(clamp(col[1], 0, 255));
      rgb[idx + 2] = Math.round(clamp(col[2], 0, 255));
    }
  }

  return encodePngRgb(size, size, rgb);
}

const outDir = path.resolve('apps/web/public/icons');
fs.mkdirSync(outDir, { recursive: true });

fs.writeFileSync(path.join(outDir, 'icon-192.png'), renderIcon(192, 1.0));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), renderIcon(512, 1.0));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), renderIcon(512, 0.78));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon-180.png'), renderIcon(180, 0.92));

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#183a8e"/>
      <stop offset="100%" stop-color="#2563eb"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="url(#bg)"/>
  <rect x="13" y="18" width="38" height="28" rx="8" fill="#ffffff" fill-opacity="0.16" stroke="#ffffff" stroke-opacity="0.45" stroke-width="1.5"/>
  <circle cx="27" cy="32" r="8" fill="#ffffff" fill-opacity="0.95"/>
  <circle cx="37" cy="32" r="8" fill="#6ee7b7" fill-opacity="0.9"/>
</svg>
`;
fs.writeFileSync(path.join(outDir, 'favicon.svg'), faviconSvg, 'utf8');

console.log('[icons] Generated opaque PNG icons and favicon.svg in apps/web/public/icons/');
