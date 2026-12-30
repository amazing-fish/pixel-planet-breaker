import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { deflateSync } from 'node:zlib';

// Outputs crisp integer-upscaled square PNG icons:
// - 1024x1024 (32x32 grid * 32x scale) for HarmonyOS & AGC large icon
// - 216x216   (36x36 grid * 6x scale, centered +2px margin) for AGC small icon

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function hex(h) {
  const v = parseInt(h.slice(1), 16);
  return [(v >>> 16) & 255, (v >>> 8) & 255, v & 255, 255];
}

function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    Math.round(a[0] + (b[0] - a[0]) * k),
    Math.round(a[1] + (b[1] - a[1]) * k),
    Math.round(a[2] + (b[2] - a[2]) * k),
    255
  ];
}

function hash2(x, y) {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

const C_BG_TOP = hex('#080716');
const C_BG_BOT = hex('#0f0d24');
const C_SHADOW = hex('#1b1433');
const C_LAND_A = hex('#3aa884');
const C_LAND_B = hex('#58ce98');
const C_OCEAN_A = hex('#206298');
const C_OCEAN_B = hex('#3492ba');
const C_ICE = hex('#cef2f8');
const C_RIM = hex('#64f0d8');
const C_ROCK = hex('#3f4870');
const C_CORE = hex('#ffe56e');
const C_MANTLE = hex('#f5a64c');
const C_HOT = hex('#fff6c4');
const C_STAR = hex('#e6e8ff');
const C_GOLD_STAR = hex('#f7d774');

// Star coords (in 32x32 base space)
const stars = [
  [5, 5, C_STAR],
  [26, 6, C_GOLD_STAR],
  [7, 25, C_RIM],
  [25, 24, C_STAR],
  [27, 13, C_STAR],
  [4, 15, C_STAR]
];

function renderIconPng(grid, scale, offset) {
  const size = grid * scale;
  const pixels = new Uint8Array(grid * grid * 4);

  function setPx(x, y, rgba) {
    if (x < 0 || x >= grid || y < 0 || y >= grid) return;
    const off = (y * grid + x) * 4;
    pixels[off] = rgba[0];
    pixels[off + 1] = rgba[1];
    pixels[off + 2] = rgba[2];
    pixels[off + 3] = rgba[3];
  }

  for (let y = 0; y < grid; y++) {
    for (let x = 0; x < grid; x++) {
      // Shift into base 32x32 design coordinates so planet stays centered with seamless space margin
      const lx = x - offset;
      const ly = y - offset;

      // Full-bleed deep-space background (safe for HarmonyOS squircle/circle/square icon masks)
      const tBg = y / (grid - 1);
      let col = mix(C_BG_TOP, C_BG_BOT, tBg);

      // Subtle radial halo around center planet + gentle corner vignette
      const dx = lx - 15.5;
      const dy = ly - 15.5;
      const dist = Math.sqrt(dx * dx + dy * dy);
      if (dist < 14.4 && dist > 10.2) {
        const glow = (14.4 - dist) / 4.2;
        col = mix(col, C_RIM, glow * 0.24);
      } else if (dist > 16) {
        const vig = Math.min(1, (dist - 16) / 8);
        col = mix(col, [5, 4, 12, 255], vig * 0.45);
      }

      // 3D Shaded Emerald Pixel Planet (radius 10.6)
      const pr = 10.6;
      if (dist <= pr) {
        const nx = dx / pr;
        const ny = dy / pr;
        const nz = Math.sqrt(Math.max(0, 1 - nx * nx - ny * ny));
        const ndl = Math.max(0, nx * -0.58 + ny * -0.52 + nz * 0.63);
        const n = hash2(lx + 11, ly + 7);

        // Diagonal golden-amber carved core fissure across lower-right hemisphere
        const crackDist = Math.abs((dx * 0.68 - dy * 0.73) - 1.2 + Math.sin(dx * 0.6) * 0.45);
        const inCrackBox = dx > -3.5 && dx < 8.5 && dy > -2.5 && dy < 7.5;
        if (inCrackBox && crackDist < 0.85 && dist < pr - 0.3) {
          col = dist < 4.5 ? C_HOT : C_CORE;
        } else if (inCrackBox && crackDist < 1.85 && dist < pr - 0.3) {
          col = C_MANTLE;
        } else if (inCrackBox && crackDist < 2.75 && dist < pr - 0.4) {
          col = mix(C_ROCK, C_SHADOW, 0.25);
        } else {
          // Biome: clean ice cap, emerald continents, deep blue ocean
          if (ny < -0.72 + (n - 0.5) * 0.14) {
            col = C_ICE;
          } else {
            const cont = Math.sin(lx * 0.42 + ly * 0.15) * 0.5 + Math.cos(ly * 0.48 - lx * 0.28) * 0.5;
            if (cont < -0.08) {
              col = n > 0.62 ? C_OCEAN_B : C_OCEAN_A;
            } else {
              col = n > 0.48 ? C_LAND_B : C_LAND_A;
            }
          }
          // Cool purple shadow terminator
          const shadowMix = Math.min(0.76, (1 - Math.min(1, 0.28 + ndl * 0.88)) * 0.82);
          col = mix(col, C_SHADOW, shadowMix);

          // Luminous atmospheric rim light on top-left lit edge
          if (nz < 0.42 && ndl > 0.2) {
            col = mix(col, C_RIM, 0.55);
          }
          if (ndl > 0.72) {
            col = mix(col, [255, 250, 224, 255], 0.35);
          }
        }
      }

      setPx(x, y, col);
    }
  }

  // Add crisp background pixel stars & 3 ejected gold sparks
  for (const [sx, sy, sc] of stars) {
    setPx(sx + offset, sy + offset, sc);
  }
  setPx(23 + offset, 19 + offset, C_CORE);
  setPx(25 + offset, 21 + offset, C_MANTLE);
  setPx(24 + offset, 17 + offset, C_HOT);

  // Upscale grid -> size with nearest-neighbor and PNG scanline filter byte 0
  const raw = Buffer.alloc(size * (1 + size * 4));
  for (let y = 0; y < size; y++) {
    const sy = Math.floor(y / scale);
    const rowStart = y * (1 + size * 4);
    raw[rowStart] = 0;
    for (let x = 0; x < size; x++) {
      const sx = Math.floor(x / scale);
      const src = (sy * grid + sx) * 4;
      const dst = rowStart + 1 + x * 4;
      raw[dst] = pixels[src];
      raw[dst + 1] = pixels[src + 1];
      raw[dst + 2] = pixels[src + 2];
      raw[dst + 3] = pixels[src + 3];
    }
  }

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  return {
    size,
    png: Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      pngChunk('IHDR', ihdr),
      pngChunk('IDAT', deflateSync(raw, { level: 9 })),
      pngChunk('IEND', Buffer.alloc(0))
    ])
  };
}

function writeTargets(rendered, targets) {
  for (const out of targets) {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, rendered.png);
    console.log(`Generated ${out} (${rendered.size}x${rendered.size}, ${rendered.png.length} bytes)`);
  }
}

writeTargets(renderIconPng(32, 32, 0), [
  'AppScope/resources/base/media/app_icon.png',
  'entry/src/main/resources/base/media/app_icon.png',
  'entry/src/main/resources/base/media/startIcon.png',
  'assets/store/app_icon_1024x1024.png'
]);

writeTargets(renderIconPng(36, 6, 2), [
  'assets/store/app_icon_216x216.png'
]);

