import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const outDir = path.join(rootDir, 'www', 'icons');
fs.mkdirSync(outDir, { recursive: true });

// CRC32 table for PNG chunks
const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  crcTable[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    raw[y * (stride + 1)] = 0; // filter none
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0))
  ]);
}

function blendPixel(buf, size, x, y, r, g, b, a = 1) {
  if (x < 0 || y < 0 || x >= size || y >= size || a <= 0) return;
  const idx = (y * size + x) * 4;
  const inv = 1 - a;
  const srcA = a;
  const dstA = buf[idx + 3] / 255;
  const outA = srcA + dstA * inv;
  if (outA <= 0) return;
  buf[idx] = Math.round((r * srcA + buf[idx] * dstA * inv) / outA);
  buf[idx + 1] = Math.round((g * srcA + buf[idx + 1] * dstA * inv) / outA);
  buf[idx + 2] = Math.round((b * srcA + buf[idx + 2] * dstA * inv) / outA);
  buf[idx + 3] = Math.round(outA * 255);
}

function sdRoundedBox(px, py, cx, cy, hw, hh, r) {
  const dx = Math.abs(px - cx) - (hw - r);
  const dy = Math.abs(py - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

function sdSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const c1 = vx * wx + vy * wy;
  const c2 = vx * vx + vy * vy;
  const t = Math.max(0, Math.min(1, c1 / c2));
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function clamp01(v) {
  return Math.max(0, Math.min(1, v));
}

function renderIcon(size, maskable = false) {
  const buf = Buffer.alloc(size * size * 4);
  const aa = 1.6 / size;

  // All geometry defined in normalized [0..1] space
  const cosT = Math.cos(-0.62);
  const sinT = Math.sin(-0.62);

  for (let y = 0; y < size; y++) {
    const ny = (y + 0.5) / size;
    for (let x = 0; x < size; x++) {
      const nx = (x + 0.5) / size;

      // Outer rounded square mask (full bleed for maskable)
      let outerAlpha = 1;
      if (!maskable) {
        const dOuter = sdRoundedBox(nx, ny, 0.5, 0.5, 0.48, 0.48, 0.19);
        outerAlpha = clamp01(0.5 - dOuter / aa);
        if (outerAlpha <= 0) continue;
      }

      // Diagonal background: Blue top-left, Red bottom-right
      const diag = (nx + ny) - 1.0;
      const redSide = clamp01(0.5 + diag / (aa * 1.5));

      let r = 34 + (255 - 34) * redSide;
      let g = 108 + (59 - 108) * redSide;
      let b = 255 + (78 - 255) * redSide;

      // Subtle diagonal highlights
      const glowBlue = Math.max(0, 1 - Math.hypot(nx - 0.18, ny - 0.2) * 1.7);
      const glowRed = Math.max(0, 1 - Math.hypot(nx - 0.82, ny - 0.82) * 1.7);
      r = Math.min(255, r + glowBlue * 28 + glowRed * 24);
      g = Math.min(255, g + glowBlue * 46 + glowRed * 18);
      b = Math.min(255, b + glowBlue * 20 + glowRed * 10);

      // Subtle dark stripe divider under phone
      const dStripe = Math.abs(diag) - 0.014;
      if (dStripe < aa) {
        const sa = clamp01(0.5 - dStripe / aa) * 0.22;
        r *= (1 - sa);
        g *= (1 - sa);
        b *= (1 - sa);
      }

      // Tilted phone frame in center
      const dx = nx - 0.5;
      const dy = ny - 0.5;
      const rx = dx * cosT - dy * sinT;
      const ry = dx * sinT + dy * cosT;

      // Drop shadow under phone
      const dShadow = sdRoundedBox(rx - 0.018, ry - 0.028, 0, 0, 0.22, 0.37, 0.068);
      if (dShadow < 0.04) {
        const sha = clamp01(1 - (dShadow + 0.01) / 0.05) * 0.36;
        r *= (1 - sha);
        g *= (1 - sha);
        b *= (1 - sha);
      }

      // Phone body (deep navy)
      const dPhone = sdRoundedBox(rx, ry, 0, 0, 0.22, 0.37, 0.068);
      if (dPhone < aa) {
        const pa = clamp01(0.5 - dPhone / aa);
        r = r * (1 - pa) + 20 * pa;
        g = g * (1 - pa) + 24 * pa;
        b = b * (1 - pa) + 43 * pa;
      }

      // Emerald table screen
      const dScreen = sdRoundedBox(rx, ry, 0, 0, 0.175, 0.32, 0.036);
      if (dScreen < aa) {
        const sa = clamp01(0.5 - dScreen / aa);
        const shade = 0.94 + 0.08 * (0.5 - ry);
        const sr = 29 * shade;
        const sg = 186 * shade;
        const sb = 132 * shade;
        r = r * (1 - sa) + sr * sa;
        g = g * (1 - sa) + sg * sa;
        b = b * (1 - sa) + sb * sa;

        // Center table line + net
        const dMidLine = Math.abs(rx) - 0.008;
        if (dMidLine < aa) {
          const la = clamp01(0.5 - dMidLine / aa) * 0.55 * sa;
          r = r * (1 - la) + 255 * la;
          g = g * (1 - la) + 255 * la;
          b = b * (1 - la) + 255 * la;
        }
        const dNet = Math.abs(ry) - 0.016;
        if (dNet < aa) {
          const na = clamp01(0.5 - dNet / aa) * sa;
          r = r * (1 - na) + 20 * na;
          g = g * (1 - na) + 24 * na;
          b = b * (1 - na) + 43 * na;
          const dNetCore = Math.abs(ry) - 0.0055;
          if (dNetCore < aa) {
            const ca = clamp01(0.5 - dNetCore / aa) * sa;
            r = r * (1 - ca) + 255 * ca;
            g = g * (1 - ca) + 255 * ca;
            b = b * (1 - ca) + 255 * ca;
          }
        }
      }

      // Blue paddle (top half of phone)
      const bpX = -0.025, bpY = -0.175;
      const dBpHandle = sdSegment(rx, ry, bpX + 0.04, bpY - 0.045, bpX + 0.095, bpY - 0.095) - 0.018;
      if (dBpHandle < aa) {
        const ha = clamp01(0.5 - dBpHandle / aa);
        r = r * (1 - ha) + 20 * ha;
        g = g * (1 - ha) + 24 * ha;
        b = b * (1 - ha) + 43 * ha;
        const dHIn = dBpHandle + 0.008;
        if (dHIn < aa) {
          const ia = clamp01(0.5 - dHIn / aa);
          r = r * (1 - ia) + 146 * ia;
          g = g * (1 - ia) + 92 * ia;
          b = b * (1 - ia) + 52 * ia;
        }
      }
      const dBpHead = Math.hypot(rx - bpX, ry - bpY) - 0.078;
      if (dBpHead < aa) {
        const ha = clamp01(0.5 - dBpHead / aa);
        r = r * (1 - ha) + 20 * ha;
        g = g * (1 - ha) + 24 * ha;
        b = b * (1 - ha) + 43 * ha;
        const dIn = dBpHead + 0.012;
        if (dIn < aa) {
          const ia = clamp01(0.5 - dIn / aa);
          r = r * (1 - ia) + 37 * ia;
          g = g * (1 - ia) + 117 * ia;
          b = b * (1 - ia) + 255 * ia;
        }
        const dGloss = Math.hypot(rx - (bpX - 0.022), ry - (bpY - 0.022)) - 0.018;
        if (dGloss < aa) {
          const ga = clamp01(0.5 - dGloss / aa) * 0.45 * clamp01(0.5 - dIn / aa);
          r = r * (1 - ga) + 255 * ga;
          g = g * (1 - ga) + 255 * ga;
          b = b * (1 - ga) + 255 * ga;
        }
      }

      // Red paddle (bottom half of phone)
      const rpX = 0.025, rpY = 0.175;
      const dRpHandle = sdSegment(rx, ry, rpX - 0.04, rpY + 0.045, rpX - 0.095, rpY + 0.095) - 0.018;
      if (dRpHandle < aa) {
        const ha = clamp01(0.5 - dRpHandle / aa);
        r = r * (1 - ha) + 20 * ha;
        g = g * (1 - ha) + 24 * ha;
        b = b * (1 - ha) + 43 * ha;
        const dHIn = dRpHandle + 0.008;
        if (dHIn < aa) {
          const ia = clamp01(0.5 - dHIn / aa);
          r = r * (1 - ia) + 146 * ia;
          g = g * (1 - ia) + 92 * ia;
          b = b * (1 - ia) + 52 * ia;
        }
      }
      const dRpHead = Math.hypot(rx - rpX, ry - rpY) - 0.078;
      if (dRpHead < aa) {
        const ha = clamp01(0.5 - dRpHead / aa);
        r = r * (1 - ha) + 20 * ha;
        g = g * (1 - ha) + 24 * ha;
        b = b * (1 - ha) + 43 * ha;
        const dIn = dRpHead + 0.012;
        if (dIn < aa) {
          const ia = clamp01(0.5 - dIn / aa);
          r = r * (1 - ia) + 255 * ia;
          g = g * (1 - ia) + 59 * ia;
          b = b * (1 - ia) + 78 * ia;
        }
        const dGloss = Math.hypot(rx - (rpX - 0.022), ry - (rpY - 0.022)) - 0.018;
        if (dGloss < aa) {
          const ga = clamp01(0.5 - dGloss / aa) * 0.45 * clamp01(0.5 - dIn / aa);
          r = r * (1 - ga) + 255 * ga;
          g = g * (1 - ga) + 255 * ga;
          b = b * (1 - ga) + 255 * ga;
        }
      }

      // Ball trail
      const dTrail = sdSegment(rx, ry, 0.02, 0.10, 0.055, -0.025) - 0.024;
      if (dTrail < aa) {
        const ta = clamp01(0.5 - dTrail / aa) * 0.55;
        r = r * (1 - ta) + 255 * ta;
        g = g * (1 - ta) + 236 * ta;
        b = b * (1 - ta) + 128 * ta;
      }

      // Yellow ping-pong ball with crisp outline
      const ballX = 0.058, ballY = -0.032;
      const dBall = Math.hypot(rx - ballX, ry - ballY) - 0.044;
      if (dBall < aa) {
        const ba = clamp01(0.5 - dBall / aa);
        r = r * (1 - ba) + 20 * ba;
        g = g * (1 - ba) + 24 * ba;
        b = b * (1 - ba) + 43 * ba;
        const dIn = dBall + 0.012;
        if (dIn < aa) {
          const ia = clamp01(0.5 - dIn / aa);
          r = r * (1 - ia) + 255 * ia;
          g = g * (1 - ia) + 214 * ia;
          b = b * (1 - ia) + 10 * ia;
        }
        const dHi = Math.hypot(rx - (ballX - 0.012), ry - (ballY - 0.012)) - 0.011;
        if (dHi < aa) {
          const ha = clamp01(0.5 - dHi / aa) * 0.7;
          r = r * (1 - ha) + 255 * ha;
          g = g * (1 - ha) + 255 * ha;
          b = b * (1 - ha) + 255 * ha;
        }
      }

      // Gold star accents in opposite corners (commemorative badge touch)
      const dStar1 = Math.hypot(nx - 0.19, ny - 0.80) - 0.022;
      const dStar2 = Math.hypot(nx - 0.81, ny - 0.20) - 0.022;
      if (dStar1 < aa || dStar2 < aa) {
        const sa = Math.max(clamp01(0.5 - dStar1 / aa), clamp01(0.5 - dStar2 / aa));
        r = r * (1 - sa) + 255 * sa;
        g = g * (1 - sa) + 214 * sa;
        b = b * (1 - sa) + 64 * sa;
      }

      // Subtle glossy rim stroke on non-maskable icon
      if (!maskable) {
        const dEdge = sdRoundedBox(nx, ny, 0.5, 0.5, 0.468, 0.468, 0.18);
        if (Math.abs(dEdge) < 0.008) {
          const ea = clamp01(1 - Math.abs(dEdge) / 0.008) * 0.28;
          r = r * (1 - ea) + 255 * ea;
          g = g * (1 - ea) + 255 * ea;
          b = b * (1 - ea) + 255 * ea;
        }
      }

      blendPixel(buf, size, x, y, Math.round(r), Math.round(g), Math.round(b), outerAlpha);
    }
  }
  return encodePNG(size, size, buf);
}

const targets = [
  { file: 'icon-192.png', size: 192, maskable: false },
  { file: 'icon-512.png', size: 512, maskable: false },
  { file: 'icon-maskable-512.png', size: 512, maskable: true }
];

for (const t of targets) {
  const png = renderIcon(t.size, t.maskable);
  const fullPath = path.join(outDir, t.file);
  fs.writeFileSync(fullPath, png);
  console.log(`Generated ${t.file} (${png.length} bytes)`);
}

// Also copy to Capacitor Android mipmaps if android/ exists
const androidRes = path.join(rootDir, 'android', 'app', 'src', 'main', 'res');
if (fs.existsSync(androidRes)) {
  const densities = [
    { dir: 'mipmap-mdpi', size: 48 },
    { dir: 'mipmap-hdpi', size: 72 },
    { dir: 'mipmap-xhdpi', size: 96 },
    { dir: 'mipmap-xxhdpi', size: 144 },
    { dir: 'mipmap-xxxhdpi', size: 192 }
  ];
  for (const d of densities) {
    const dirPath = path.join(androidRes, d.dir);
    if (fs.existsSync(dirPath)) {
      const png = renderIcon(d.size, false);
      fs.writeFileSync(path.join(dirPath, 'ic_launcher.png'), png);
      fs.writeFileSync(path.join(dirPath, 'ic_launcher_round.png'), png);
      fs.writeFileSync(path.join(dirPath, 'ic_launcher_foreground.png'), renderIcon(d.size, true));
      console.log(`Updated Android icons in ${d.dir} (${d.size}px)`);
    }
  }
}
