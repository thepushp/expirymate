/* eslint-disable no-undef, no-console -- standalone Node script, not app code */
/**
 * Generates every ExpiryMate icon asset from one set of geometry.
 *
 *   npm i --no-save sharp   (not a project dependency)
 *   node assets/branding/generate-icons.js
 *
 * Concept: a white calendar with balanced binder rings and one bold two-tone leaf. The leaf is split along its
 * centre line into a deep and a fresh green, which gives depth without thin veins and stays readable at 48 px.
 */
const sharp = require('sharp');
const fs = require('fs');
const path = require('path');

const IMAGES = path.join(__dirname, '..', 'images');
const BRANDING = __dirname;

// ---- palette -------------------------------------------------------------
const EMERALD_TOP = '#17A057';
const EMERALD_BOTTOM = '#08532C';
const LEAF_DEEP = '#0F7A40';
const LEAF_FRESH = '#3CC07A';
const SPLASH_BG = '#128538'; // app.json expo-splash-screen backgroundColor

const lerp = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [r, g, bl] = p(a).map((v, i) => Math.round(v + (p(b)[i] - v) * t));
  return `#${[r, g, bl].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
};

// ---- geometry (1024 canvas) ---------------------------------------------
const CAL = { x: 192, y: 250, w: 640, h: 580, r: 110 };
const CX = CAL.x + CAL.w / 2;
const CY = CAL.y + CAL.h / 2;
const RING_DX = 150;
// Leaf, built on its own axis: base at (0,0), tip at (L,0). Rounded base, pointed tip (about 70 degrees).
const L = 410;
const HALF = 130; // controls the fullness of the leaf
const upper = `C${0.16 * L},${-HALF * 1.5} ${0.6 * L},${-HALF * 1.1} ${L},0`;
const lower = `C${0.6 * L},${HALF * 1.1} ${0.16 * L},${HALF * 1.5} 0,0`;
const LEAF = `M0,0 ${upper} ${lower} Z`;
const LEAF_FRESH_HALF = `M0,0 L${L},0 ${lower} Z`; // the half below the centre line
const STEM_LEN = 64;
const LEAF_ANGLE = -48; // degrees; the tip points to the upper right
const LEAF_SCALE = 1.0;

// Optical centring from the leaf's real bounds (sampled curve + stem), so it sits in the middle of the calendar.
function leafBounds() {
  const rad = (LEAF_ANGLE * Math.PI) / 180;
  const pts = [];
  const bez = (p0, p1, p2, p3, t) => {
    const u = 1 - t;
    return [
      u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
      u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
    ];
  };
  for (let i = 0; i <= 60; i++) {
    const t = i / 60;
    pts.push(bez([0, 0], [0.16 * L, -HALF * 1.5], [0.6 * L, -HALF * 1.1], [L, 0], t));
    pts.push(bez([L, 0], [0.6 * L, HALF * 1.1], [0.16 * L, HALF * 1.5], [0, 0], t));
  }
  pts.push([-STEM_LEN, 0]);
  const xs = pts.map(([x, y]) => (x * Math.cos(rad) - y * Math.sin(rad)) * LEAF_SCALE);
  const ys = pts.map(([x, y]) => (x * Math.sin(rad) + y * Math.cos(rad)) * LEAF_SCALE);
  return {
    cx: (Math.min(...xs) + Math.max(...xs)) / 2,
    cy: (Math.min(...ys) + Math.max(...ys)) / 2,
  };
}
const lb = leafBounds();
const LEAF_T = `translate(${CX - lb.cx} ${CY + 8 - lb.cy}) rotate(${LEAF_ANGLE}) scale(${LEAF_SCALE})`;
const STEM = (c) =>
  `<path d="M0,0 L${-STEM_LEN},0" stroke="${c}" stroke-width="32" stroke-linecap="round"/>`;

// `gap` is either one colour or a [top, bottom] pair; each ring then uses the gradient colour at its own position.
const gradientAt = (pair, px, py) => {
  const t = ((px / 1024 - 0.1) * 0.8 + py / 1024) / 1.64;
  return lerp(pair[0], pair[1], Math.min(1, Math.max(0, t)));
};
const rings = (fill, gap) =>
  [CX - RING_DX, CX + RING_DX]
    .map((x) => {
      const g = Array.isArray(gap) ? gradientAt(gap, x, 250) : gap;
      return `<rect x="${x - 21}" y="190" width="42" height="120" rx="21" fill="${fill}" stroke="${g}" stroke-width="14"/>`;
    })
    .join('');
const calendar = (fill, gap) =>
  `<rect x="${CAL.x}" y="${CAL.y}" width="${CAL.w}" height="${CAL.h}" rx="${CAL.r}" fill="${fill}"/>${rings(fill, gap)}`;
const leaf = (deep, fresh) =>
  `<g transform="${LEAF_T}">${STEM(deep)}<path d="${LEAF}" fill="${deep}"/><path d="${LEAF_FRESH_HALF}" fill="${fresh}"/></g>`;
const gradient = (a, b) =>
  `<defs><linearGradient id="g" x1="0.1" y1="0" x2="0.9" y2="1"><stop offset="0" stop-color="${a}"/>` +
  `<stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="1024" height="1024" fill="url(#g)"/>`;
const scaled = (inner, s) =>
  `<g transform="translate(512 512) scale(${s}) translate(-512 -512)">${inner}</g>`;

/** Leaf-shaped hole through the calendar, for single-colour (themed / notification) icons. */
const silhouette = (color) =>
  `<defs><mask id="m"><rect width="1024" height="1024" fill="#fff"/><g transform="${LEAF_T}"><path d="${LEAF}" fill="#000"/>` +
  `${STEM('#000')}</g></mask></defs>` +
  `<g mask="url(#m)"><rect x="${CAL.x}" y="${CAL.y}" width="${CAL.w}" height="${CAL.h}" rx="${CAL.r}" fill="${color}"/>` +
  [CX - RING_DX, CX + RING_DX]
    .map((x) => `<rect x="${x - 21}" y="190" width="42" height="120" rx="21" fill="${color}"/>`)
    .join('') +
  `</g>`;

// Ring gaps should look like the background behind them (the gradient at roughly 25% height).
const gapLight = [EMERALD_TOP, EMERALD_BOTTOM];
const gapDark = ['#10281C', '#07120D'];

const art = {
  light:
    gradient(EMERALD_TOP, EMERALD_BOTTOM) +
    calendar('#FFFFFF', gapLight) +
    leaf(LEAF_DEEP, LEAF_FRESH),
  dark: gradient('#10281C', '#07120D') + calendar('#EAF3EC', gapDark) + leaf('#1E9A57', '#5ED79A'),
  tinted:
    `<rect width="1024" height="1024" fill="#000"/>` +
    calendar('#E8E8E8', '#050505') +
    leaf('#5A5A5A', '#9A9A9A'),
  background: gradient(EMERALD_TOP, EMERALD_BOTTOM),
  foreground: scaled(calendar('#FFFFFF', gapLight) + leaf(LEAF_DEEP, LEAF_FRESH), 0.78),
  monochrome: scaled(silhouette('#000'), 0.78),
  splash: calendar('#FFFFFF', SPLASH_BG) + leaf(LEAF_DEEP, LEAF_FRESH),
  notification: silhouette('#FFF'),
};

const svg = (inner, viewBox = '0 0 1024 1024') =>
  Buffer.from(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${viewBox}" width="1024" height="1024">${inner}</svg>`,
  );

async function write(file, inner, size, { flatten } = {}) {
  let img = sharp(
    svg(inner, file === 'notification-icon.png' ? '150 140 724 724' : undefined),
  ).resize(size, size);
  if (flatten) img = img.flatten({ background: flatten }); // iOS icons must not contain transparency
  await img.png().toFile(path.join(IMAGES, file));
  console.log('wrote', file, size);
}

(async () => {
  await write('icon.png', art.light, 1024, { flatten: EMERALD_BOTTOM });
  await write('icon-dark.png', art.dark, 1024, { flatten: '#07120D' });
  await write('icon-tinted.png', art.tinted, 1024, { flatten: '#000000' });
  await write('android-icon-background.png', art.background, 1024);
  await write('android-icon-foreground.png', art.foreground, 1024);
  await write('android-icon-monochrome.png', art.monochrome, 1024);
  await write('splash-icon.png', art.splash, 1024);
  await write('notification-icon.png', art.notification, 96);

  // High-resolution masters: editable SVGs plus a 2048 px render.
  const masters = {
    'expirymate-icon': art.light,
    'expirymate-icon-dark': art.dark,
    'expirymate-icon-tinted': art.tinted,
  };
  for (const [name, inner] of Object.entries(masters)) {
    fs.writeFileSync(path.join(BRANDING, `${name}.svg`), svg(inner));
  }
  fs.writeFileSync(path.join(BRANDING, 'expirymate-icon-foreground.svg'), svg(art.foreground));
  fs.writeFileSync(path.join(BRANDING, 'expirymate-icon-background.svg'), svg(art.background));
  await sharp(svg(art.light))
    .resize(2048, 2048)
    .png()
    .toFile(path.join(BRANDING, 'expirymate-icon-master-2048.png'));
  console.log('masters written');
})();
