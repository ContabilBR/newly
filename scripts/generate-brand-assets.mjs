/**
 * Generates PromptRoll Teleprompter brand assets:
 *  - assets/icon.png          (1024×1024, opaque)
 *  - assets/images/newly.png  (1024×1024, opaque — same as icon)
 *  - assets/splash-icon.png   (2048×2048, opaque)
 */

import sharp from 'sharp';
import { writeFileSync } from 'fs';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');

// ─── colour palette ───────────────────────────────────────────────────────────
const NAVY   = '#0A0F1C';
const BLACK  = '#000000';
const CYAN   = '#22D3EE';
const BLUE   = '#2563EB';
const WHITE  = '#FFFFFF';

// ─── helpers ──────────────────────────────────────────────────────────────────
/** Convert hex to rgb object */
function hex(h) {
  const v = parseInt(h.replace('#',''), 16);
  return { r: (v>>16)&255, g: (v>>8)&255, b: v&255 };
}

// ─── ICON SVG (1024×1024) ─────────────────────────────────────────────────────
// The emblem occupies ~65% of canvas (≈666px), centred.
// Squircle border-radius ≈ 30% of emblem size.
// "P" + three speed-lines on its left, cyan→blue gradient.

function buildIconSVG(size = 1024) {
  const cx = size / 2;
  const cy = size / 2;

  // Emblem square: 65% of canvas
  const emblemSize = Math.round(size * 0.65);
  const ex = cx - emblemSize / 2;
  const ey = cy - emblemSize / 2;
  const er = Math.round(emblemSize * 0.22); // squircle radius

  // Stroke width scales with size
  const strokeW = Math.round(size * 0.004);
  const glowR   = Math.round(size * 0.007);

  // "P" glyph + speed-lines, drawn in a local 200×200 coordinate space
  // then scaled/translated to fit inside the emblem with ~20% padding
  const glyphPad  = emblemSize * 0.20;
  const glyphSize = emblemSize - glyphPad * 2;
  const gx = ex + glyphPad;
  const gy = ey + glyphPad;
  const gs = glyphSize; // glyph bounding box side

  // We'll define the glyph in a 200×200 unit space, then transform
  // The "P" stem is on the right; speed-lines extend left from the bowl
  // Coordinates tuned to match the marketing image reference

  const u = gs / 200; // 1 unit in px

  // P letter path (in 200×200 units, origin top-left of glyph box)
  // Stem: x=110..140, y=20..180
  // Bowl: arc from (110,20) to (110,100), bulging right to x≈175
  // Speed lines: 3 horizontal lines to the left of the bowl
  //   Line 1 (top):    x=20..95,  y=38,  height=14
  //   Line 2 (middle): x=30..95,  y=68,  height=14
  //   Line 3 (bottom): x=40..95,  y=98,  height=14
  // All with rounded caps

  const stemX1 = 108, stemX2 = 138;
  const stemY1 = 20,  stemY2 = 182;
  const stemR  = 14;

  // Bowl: rounded rectangle on right side of stem
  const bowlX1 = stemX1, bowlX2 = 178;
  const bowlY1 = stemY1, bowlY2 = 102;
  const bowlR  = 34;

  // Speed lines (left of bowl)
  const lineH  = 13;
  const lineR  = lineH / 2;
  const lines  = [
    { x1: 18, x2: 98, y: 38 },
    { x1: 30, x2: 98, y: 62 },
    { x1: 42, x2: 98, y: 86 },
  ];

  // Build path for the P (stem + bowl as a combined shape)
  // We use two rounded rects that overlap; the bowl sits on top of the stem
  const stemPath = `M ${stemX1+stemR},${stemY1}
    L ${stemX2-stemR},${stemY1}
    Q ${stemX2},${stemY1} ${stemX2},${stemY1+stemR}
    L ${stemX2},${stemY2-stemR}
    Q ${stemX2},${stemY2} ${stemX2-stemR},${stemY2}
    L ${stemX1+stemR},${stemY2}
    Q ${stemX1},${stemY2} ${stemX1},${stemY2-stemR}
    L ${stemX1},${stemY1+stemR}
    Q ${stemX1},${stemY1} ${stemX1+stemR},${stemY1} Z`;

  const bowlPath = `M ${bowlX1+bowlR},${bowlY1}
    L ${bowlX2-bowlR},${bowlY1}
    Q ${bowlX2},${bowlY1} ${bowlX2},${bowlY1+bowlR}
    L ${bowlX2},${bowlY2-bowlR}
    Q ${bowlX2},${bowlY2} ${bowlX2-bowlR},${bowlY2}
    L ${bowlX1+bowlR},${bowlY2}
    Q ${bowlX1},${bowlY2} ${bowlX1},${bowlY2-bowlR}
    L ${bowlX1},${bowlY1+bowlR}
    Q ${bowlX1},${bowlY1} ${bowlX1+bowlR},${bowlY1} Z`;

  const linePaths = lines.map(l =>
    `M ${l.x1+lineR},${l.y}
     L ${l.x2-lineR},${l.y}
     Q ${l.x2},${l.y} ${l.x2},${l.y+lineR}
     L ${l.x2},${l.y+lineH-lineR}
     Q ${l.x2},${l.y+lineH} ${l.x2-lineR},${l.y+lineH}
     L ${l.x1+lineR},${l.y+lineH}
     Q ${l.x1},${l.y+lineH} ${l.x1},${l.y+lineH-lineR}
     L ${l.x1},${l.y+lineR}
     Q ${l.x1},${l.y} ${l.x1+lineR},${l.y} Z`
  ).join(' ');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <!-- Background radial gradient: navy centre → black edges -->
    <radialGradient id="bgGrad" cx="50%" cy="50%" r="70%">
      <stop offset="0%"   stop-color="${NAVY}"/>
      <stop offset="100%" stop-color="${BLACK}"/>
    </radialGradient>

    <!-- Emblem fill: very dark charcoal -->
    <linearGradient id="emblemFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="#0D1220"/>
      <stop offset="100%" stop-color="#080B14"/>
    </linearGradient>

    <!-- Glyph gradient: cyan → blue (left to right) -->
    <linearGradient id="glyphGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%"   stop-color="${CYAN}"/>
      <stop offset="100%" stop-color="${BLUE}"/>
    </linearGradient>

    <!-- Stroke gradient for squircle border -->
    <linearGradient id="strokeGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%"   stop-color="${CYAN}" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="${BLUE}" stop-opacity="0.6"/>
    </linearGradient>

    <!-- Outer glow filter for the emblem -->
    <filter id="outerGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="${glowR * 3}" result="blur"/>
      <feColorMatrix in="blur" type="matrix"
        values="0 0 0 0 0.133
                0 0 0 0 0.827
                0 0 0 0 0.933
                0 0 0 0.6 0" result="coloredBlur"/>
      <feMerge>
        <feMergeNode in="coloredBlur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <!-- Glyph glow -->
    <filter id="glyphGlow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="${Math.round(size * 0.008)}" result="blur"/>
      <feColorMatrix in="blur" type="matrix"
        values="0 0 0 0 0.133
                0 0 0 0 0.827
                0 0 0 0 0.933
                0 0 0 0.5 0" result="coloredBlur"/>
      <feMerge>
        <feMergeNode in="coloredBlur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <!-- Clip to emblem squircle -->
    <clipPath id="emblemClip">
      <rect x="${ex}" y="${ey}" width="${emblemSize}" height="${emblemSize}" rx="${er}" ry="${er}"/>
    </clipPath>
  </defs>

  <!-- Background -->
  <rect width="${size}" height="${size}" fill="url(#bgGrad)"/>

  <!-- Outer glow halo behind emblem -->
  <rect x="${ex}" y="${ey}" width="${emblemSize}" height="${emblemSize}" rx="${er}" ry="${er}"
        fill="none" stroke="${CYAN}" stroke-width="${strokeW * 6}" opacity="0.15"
        filter="url(#outerGlow)"/>

  <!-- Emblem background fill -->
  <rect x="${ex}" y="${ey}" width="${emblemSize}" height="${emblemSize}" rx="${er}" ry="${er}"
        fill="url(#emblemFill)"/>

  <!-- Glyph group: transform from 200×200 unit space to glyph bounding box -->
  <g transform="translate(${gx}, ${gy}) scale(${u})" filter="url(#glyphGlow)">
    <!-- Stem -->
    <path d="${stemPath}" fill="url(#glyphGrad)"/>
    <!-- Bowl -->
    <path d="${bowlPath}" fill="url(#glyphGrad)"/>
    <!-- Speed lines -->
    <path d="${linePaths}" fill="url(#glyphGrad)"/>
  </g>

  <!-- Squircle border stroke (on top) -->
  <rect x="${ex + strokeW/2}" y="${ey + strokeW/2}"
        width="${emblemSize - strokeW}" height="${emblemSize - strokeW}"
        rx="${er}" ry="${er}"
        fill="none" stroke="url(#strokeGrad)" stroke-width="${strokeW * 2.5}"/>
</svg>`;
}

// ─── SPLASH SVG (2048×2048) ───────────────────────────────────────────────────
function buildSplashSVG(size = 2048) {
  const cx = size / 2;

  // Icon emblem: ~30% of canvas width
  const iconSize = Math.round(size * 0.30);
  const iconX    = cx - iconSize / 2;
  const iconY    = Math.round(size * 0.18);  // top of icon

  const er = Math.round(iconSize * 0.22);
  const strokeW = Math.round(size * 0.002);
  const glowR   = Math.round(size * 0.004);

  // Glyph inside icon
  const glyphPad  = iconSize * 0.20;
  const glyphSize = iconSize - glyphPad * 2;
  const gx = iconX + glyphPad;
  const gy = iconY + glyphPad;
  const u  = glyphSize / 200;

  // Same P paths as icon
  const stemX1 = 108, stemX2 = 138, stemY1 = 20, stemY2 = 182, stemR = 14;
  const bowlX1 = stemX1, bowlX2 = 178, bowlY1 = stemY1, bowlY2 = 102, bowlR = 34;
  const lineH = 13, lineR = lineH / 2;
  const lines = [
    { x1: 18, x2: 98, y: 38 },
    { x1: 30, x2: 98, y: 62 },
    { x1: 42, x2: 98, y: 86 },
  ];

  const stemPath = `M ${stemX1+stemR},${stemY1} L ${stemX2-stemR},${stemY1} Q ${stemX2},${stemY1} ${stemX2},${stemY1+stemR} L ${stemX2},${stemY2-stemR} Q ${stemX2},${stemY2} ${stemX2-stemR},${stemY2} L ${stemX1+stemR},${stemY2} Q ${stemX1},${stemY2} ${stemX1},${stemY2-stemR} L ${stemX1},${stemY1+stemR} Q ${stemX1},${stemY1} ${stemX1+stemR},${stemY1} Z`;
  const bowlPath = `M ${bowlX1+bowlR},${bowlY1} L ${bowlX2-bowlR},${bowlY1} Q ${bowlX2},${bowlY1} ${bowlX2},${bowlY1+bowlR} L ${bowlX2},${bowlY2-bowlR} Q ${bowlX2},${bowlY2} ${bowlX2-bowlR},${bowlY2} L ${bowlX1+bowlR},${bowlY2} Q ${bowlX1},${bowlY2} ${bowlX1},${bowlY2-bowlR} L ${bowlX1},${bowlY1+bowlR} Q ${bowlX1},${bowlY1} ${bowlX1+bowlR},${bowlY1} Z`;
  const linePaths = lines.map(l =>
    `M ${l.x1+lineR},${l.y} L ${l.x2-lineR},${l.y} Q ${l.x2},${l.y} ${l.x2},${l.y+lineR} L ${l.x2},${l.y+lineH-lineR} Q ${l.x2},${l.y+lineH} ${l.x2-lineR},${l.y+lineH} L ${l.x1+lineR},${l.y+lineH} Q ${l.x1},${l.y+lineH} ${l.x1},${l.y+lineH-lineR} L ${l.x1},${l.y+lineR} Q ${l.x1},${l.y} ${l.x1+lineR},${l.y} Z`
  ).join(' ');

  // Typography layout
  const iconBottom  = iconY + iconSize;
  const wordmarkY   = iconBottom + Math.round(size * 0.07);   // "PromptRoll" baseline
  const taglineY    = wordmarkY  + Math.round(size * 0.085);  // "— Teleprompter —" baseline

  const wordmarkSize = Math.round(size * 0.075);
  const taglineSize  = Math.round(size * 0.038);
  const lineLen      = Math.round(size * 0.07);
  const lineThick    = Math.round(size * 0.003);
  const lineGap      = Math.round(size * 0.025);

  // Tagline line y-centre (vertically centred on text cap-height)
  const lineY = taglineY - taglineSize * 0.35;

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs>
    <radialGradient id="bgGrad" cx="50%" cy="50%" r="70%">
      <stop offset="0%"   stop-color="${NAVY}"/>
      <stop offset="100%" stop-color="${BLACK}"/>
    </radialGradient>

    <!-- Upper-right volumetric blue glow -->
    <radialGradient id="volGlow" cx="80%" cy="15%" r="50%">
      <stop offset="0%"   stop-color="${BLUE}" stop-opacity="0.35"/>
      <stop offset="100%" stop-color="${BLACK}" stop-opacity="0"/>
    </radialGradient>

    <linearGradient id="emblemFill" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%"   stop-color="#0D1220"/>
      <stop offset="100%" stop-color="#080B14"/>
    </linearGradient>

    <linearGradient id="glyphGrad" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0%"   stop-color="${CYAN}"/>
      <stop offset="100%" stop-color="${BLUE}"/>
    </linearGradient>

    <linearGradient id="strokeGrad" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%"   stop-color="${CYAN}" stop-opacity="0.9"/>
      <stop offset="100%" stop-color="${BLUE}" stop-opacity="0.6"/>
    </linearGradient>

    <filter id="outerGlow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="${glowR * 3}" result="blur"/>
      <feColorMatrix in="blur" type="matrix"
        values="0 0 0 0 0.133 0 0 0 0 0.827 0 0 0 0 0.933 0 0 0 0.6 0" result="coloredBlur"/>
      <feMerge>
        <feMergeNode in="coloredBlur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <filter id="glyphGlow" x="-30%" y="-30%" width="160%" height="160%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="${Math.round(size * 0.004)}" result="blur"/>
      <feColorMatrix in="blur" type="matrix"
        values="0 0 0 0 0.133 0 0 0 0 0.827 0 0 0 0 0.933 0 0 0 0.5 0" result="coloredBlur"/>
      <feMerge>
        <feMergeNode in="coloredBlur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>

    <filter id="textGlow" x="-10%" y="-30%" width="120%" height="160%">
      <feGaussianBlur in="SourceGraphic" stdDeviation="${Math.round(size * 0.006)}" result="blur"/>
      <feColorMatrix in="blur" type="matrix"
        values="0 0 0 0 0.133 0 0 0 0 0.827 0 0 0 0 0.933 0 0 0 0.4 0" result="coloredBlur"/>
      <feMerge>
        <feMergeNode in="coloredBlur"/>
        <feMergeNode in="SourceGraphic"/>
      </feMerge>
    </filter>
  </defs>

  <!-- Background -->
  <rect width="${size}" height="${size}" fill="url(#bgGrad)"/>
  <!-- Volumetric upper-right glow -->
  <rect width="${size}" height="${size}" fill="url(#volGlow)"/>

  <!-- ── Icon emblem ── -->
  <!-- Outer glow halo -->
  <rect x="${iconX}" y="${iconY}" width="${iconSize}" height="${iconSize}" rx="${er}" ry="${er}"
        fill="none" stroke="${CYAN}" stroke-width="${strokeW * 6}" opacity="0.15"
        filter="url(#outerGlow)"/>
  <!-- Emblem fill -->
  <rect x="${iconX}" y="${iconY}" width="${iconSize}" height="${iconSize}" rx="${er}" ry="${er}"
        fill="url(#emblemFill)"/>
  <!-- Glyph -->
  <g transform="translate(${gx}, ${gy}) scale(${u})" filter="url(#glyphGlow)">
    <path d="${stemPath}" fill="url(#glyphGrad)"/>
    <path d="${bowlPath}" fill="url(#glyphGrad)"/>
    <path d="${linePaths}" fill="url(#glyphGrad)"/>
  </g>
  <!-- Border stroke -->
  <rect x="${iconX + strokeW/2}" y="${iconY + strokeW/2}"
        width="${iconSize - strokeW}" height="${iconSize - strokeW}"
        rx="${er}" ry="${er}"
        fill="none" stroke="url(#strokeGrad)" stroke-width="${strokeW * 2.5}"/>

  <!-- ── Wordmark: PromptRoll ── -->
  <text x="${cx}" y="${wordmarkY}"
        font-family="'Arial Black', 'Helvetica Neue', Arial, sans-serif"
        font-weight="900"
        font-size="${wordmarkSize}"
        fill="${WHITE}"
        text-anchor="middle"
        dominant-baseline="auto">PromptRoll</text>

  <!-- ── Tagline: — Teleprompter — ── -->
  <!-- Left line -->
  <rect x="${cx - lineGap - lineLen}" y="${lineY - lineThick/2}"
        width="${lineLen}" height="${lineThick}"
        fill="${CYAN}" rx="${lineThick/2}"/>
  <!-- Tagline text -->
  <text x="${cx}" y="${taglineY}"
        font-family="'Arial', 'Helvetica Neue', Arial, sans-serif"
        font-weight="400"
        font-size="${taglineSize}"
        fill="${CYAN}"
        text-anchor="middle"
        dominant-baseline="auto"
        letter-spacing="${Math.round(size * 0.004)}"
        filter="url(#textGlow)">Teleprompter</text>
  <!-- Right line -->
  <rect x="${cx + lineGap}" y="${lineY - lineThick/2}"
        width="${lineLen}" height="${lineThick}"
        fill="${CYAN}" rx="${lineThick/2}"/>
</svg>`;
}

// ─── Render & write ───────────────────────────────────────────────────────────
async function renderSVG(svgString, outputPath, width, height) {
  const buf = Buffer.from(svgString, 'utf8');
  await sharp(buf, { density: 72 })
    .resize(width, height, { fit: 'fill' })
    .flatten({ background: { r: 10, g: 15, b: 28 } })  // navy fallback
    .png({ compressionLevel: 9 })
    .toFile(outputPath);
  console.log(`Written: ${outputPath}`);
}

async function main() {
  const iconSVG   = buildIconSVG(1024);
  const splashSVG = buildSplashSVG(2048);

  const iconPath   = resolve(root, 'assets/icon.png');
  const newlyPath  = resolve(root, 'assets/images/newly.png');
  const splashPath = resolve(root, 'assets/splash-icon.png');

  await renderSVG(iconSVG,   iconPath,   1024, 1024);
  await renderSVG(iconSVG,   newlyPath,  1024, 1024);
  await renderSVG(splashSVG, splashPath, 2048, 2048);

  console.log('All brand assets generated successfully.');
}

main().catch(err => { console.error(err); process.exit(1); });
