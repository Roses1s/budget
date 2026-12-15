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

function renderWalletIcon(size, safeScale = 1.0) {
  const rgb = Buffer.alloc(size * size * 3);
  const aa = 1.5 / size;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Normalized coords in [-0.5, 0.5]
      const nx = (x + 0.5) / size - 0.5;
      const ny = (y + 0.5) / size - 0.5;

      // Calm deep blue-indigo gradient background (fully opaque)
      const g = clamp((ny + 0.5) * 0.8 + (nx + 0.5) * 0.2, 0, 1);
      let col = [
        22 + (37 - 22) * g, // #163a8a -> #2563eb
        58 + (99 - 58) * g,
        138 + (235 - 138) * g,
      ];

      // Soft top-left highlight
      const glow = 1 - smoothstep(0.0, 0.72, Math.hypot(nx + 0.24, ny + 0.28));
      col = blend(col, [96, 165, 250], glow * 0.2);

      // Scaled wallet emblem coordinates (respects maskable safe zone)
      const sx = nx / safeScale;
      const sy = ny / safeScale;

      // 1) Subtle top back flap of wallet (mint-tinted card peeking out)
      const flapDist = sdRoundedBox(sx + 0.02, sy + 0.145, 0.22, 0.065, 0.032);
      const flapAlpha = 1 - smoothstep(-aa, aa, flapDist);
      col = blend(col, [110, 231, 183], flapAlpha * 0.92);

      // 2) Main crisp white wallet body
      const bodyDist = sdRoundedBox(sx, sy - 0.025, 0.265, 0.185, 0.058);
      const bodyAlpha = 1 - smoothstep(-aa, aa, bodyDist);
      col = blend(col, [255, 255, 255], bodyAlpha * 0.97);

      // 3) Subtle recessed inner shading line near top of wallet body
      const foldDist = sdRoundedBox(sx, sy + 0.105, 0.22, 0.008, 0.004);
      const foldAlpha = (1 - smoothstep(-aa, aa, foldDist)) * bodyAlpha;
      col = blend(col, [29, 78, 216], foldAlpha * 0.18);

      // 4) Right-side clasp pocket (deep blue inset pill)
      const claspDist = sdRoundedBox(sx - 0.165, sy - 0.025, 0.115, 0.065, 0.032);
      const claspAlpha = 1 - smoothstep(-aa, aa, claspDist);
      col = blend(col, [29, 78, 216], claspAlpha * 0.94);

      // 5) Crisp white border around clasp
      const claspRing = Math.abs(claspDist) - 0.009;
      const claspRingAlpha = 1 - smoothstep(-aa, aa, claspRing);
      col = blend(col, [255, 255, 255], claspRingAlpha * 0.85);

      // 6) Clasp snap button (bright mint-emerald dot)
      const btnDist = sdCircle(sx, sy, 0.135, 0.025, 0.026);
      const btnAlpha = 1 - smoothstep(-aa, aa, btnDist);
      col = blend(col, [110, 231, 183], btnAlpha * 0.98);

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

fs.writeFileSync(path.join(outDir, 'icon-192.png'), renderWalletIcon(192, 1.0));
fs.writeFileSync(path.join(outDir, 'icon-512.png'), renderWalletIcon(512, 1.0));
fs.writeFileSync(path.join(outDir, 'icon-maskable-512.png'), renderWalletIcon(512, 0.78));
fs.writeFileSync(path.join(outDir, 'apple-touch-icon-180.png'), renderWalletIcon(180, 0.92));

const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#163a8a"/>
      <stop offset="100%" stop-color="#2563eb"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="url(#bg)"/>
  <rect x="16" y="17" width="28" height="10" rx="4" fill="#6ee7b7"/>
  <rect x="14" y="22" width="36" height="26" rx="6" fill="#ffffff"/>
  <rect x="35" y="30" width="16" height="10" rx="4" fill="#1d4ed8" stroke="#ffffff" stroke-width="1.4"/>
  <circle cx="40.5" cy="35" r="2.2" fill="#6ee7b7"/>
</svg>
`;
fs.writeFileSync(path.join(outDir, 'favicon.svg'), faviconSvg, 'utf8');

console.log('[icons] Generated wallet PNG icons and favicon.svg in apps/web/public/icons/');
