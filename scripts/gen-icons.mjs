// Generates every logo asset from one geometry (keep in sync with src/ui/Logo.tsx):
//   public/logo.svg, PWA icons, Android launcher icons (legacy + adaptive + themed),
//   splash screens and the notification icon.
// Usage: node scripts/gen-icons.mjs
import { mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const res = join(root, 'android/app/src/main/res');

const TILE_A = '#1B6B48';
const TILE_B = '#0F4A32';
const SEGMENTS = [
  { from: 0, to: 180, color: '#FFFFFF' }, // needs 50 %
  { from: 180, to: 288, color: '#A9E4C6' }, // wants 30 %
  { from: 288, to: 360, color: '#F2C14E' }, // savings 20 %
];
const GAP = 9;

function arc(cx, cy, r, a0, a1) {
  const rad = (a) => ((a - 90) * Math.PI) / 180;
  const p = (a) => [cx + r * Math.cos(rad(a)), cy + r * Math.sin(rad(a))].map((v) => v.toFixed(3));
  const [x0, y0] = p(a0);
  const [x1, y1] = p(a1);
  return `M ${x0} ${y0} A ${r} ${r} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}

function ring(cx, cy, r, w, mono) {
  return SEGMENTS.map((s) => `<path d="${arc(cx, cy, r, s.from + GAP / 2, s.to - GAP / 2)}" stroke="${mono || s.color}" stroke-width="${w}" fill="none"/>`).join('');
}

/** size: px; shape: 'tile' | 'circle' | 'none'; scale: ring size relative to canvas */
function svg({ size = 1024, shape = 'tile', scale = 1, bg = true }) {
  const r = 25 * scale;
  const w = 14 * scale;
  const defs = `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${TILE_A}"/><stop offset="1" stop-color="${TILE_B}"/></linearGradient></defs>`;
  const back = !bg ? '' : shape === 'tile' ? '<rect width="100" height="100" rx="24" fill="url(#g)"/>' : shape === 'circle' ? '<circle cx="50" cy="50" r="50" fill="url(#g)"/>' : '<rect width="100" height="100" fill="url(#g)"/>';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 100 100">${defs}${back}${ring(50, 50, r, w)}</svg>`;
}

async function png(svgText, out, size) {
  mkdirSync(dirname(out), { recursive: true });
  await sharp(Buffer.from(svgText)).resize(size, size).png({ compressionLevel: 9 }).toFile(out);
}

// ---------- web ----------
writeFileSync(join(root, 'public/logo.svg'), svg({ size: 512 }));
await png(svg({}), join(root, 'public/icon-192.png'), 192);
await png(svg({}), join(root, 'public/icon-512.png'), 512);
await png(svg({ shape: 'square', scale: 0.8 }), join(root, 'public/icon-maskable-512.png'), 512);
writeFileSync(
  join(root, 'public/manifest.webmanifest'),
  JSON.stringify(
    {
      name: 'SmartBudget',
      short_name: 'SmartBudget',
      description: 'Budget personnel par enveloppes avec assistant IA.',
      lang: 'fr',
      start_url: '/',
      display: 'standalone',
      background_color: '#F5F7F4',
      theme_color: '#1B6B48',
      icons: [
        { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
        { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
        { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
      ],
    },
    null,
    2,
  ),
);

// ---------- Android launcher ----------
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [d, k] of Object.entries(densities)) {
  await png(svg({}), join(res, `mipmap-${d}/ic_launcher.png`), Math.round(48 * k));
  await png(svg({ shape: 'circle' }), join(res, `mipmap-${d}/ic_launcher_round.png`), Math.round(48 * k));
  // adaptive foreground: 108dp canvas, ring inside the 66dp safe zone, transparent background
  await png(svg({ bg: false, scale: 0.72 }), join(res, `mipmap-${d}/ic_launcher_foreground.png`), Math.round(108 * k));
}

// Adaptive background (gradient) + themed monochrome layer (Android 13+)
const vec = (body, vp = 108) =>
  `<?xml version="1.0" encoding="utf-8"?>\n<vector xmlns:android="http://schemas.android.com/apk/res/android" xmlns:aapt="http://schemas.android.com/aapt"\n    android:width="${vp}dp" android:height="${vp}dp" android:viewportWidth="${vp}" android:viewportHeight="${vp}">\n${body}\n</vector>\n`;
writeFileSync(
  join(res, 'drawable/ic_launcher_bg.xml'),
  vec(`    <path android:pathData="M0,0h108v108h-108z">
        <aapt:attr name="android:fillColor">
            <gradient android:type="linear" android:startX="0" android:startY="0" android:endX="108" android:endY="108">
                <item android:offset="0" android:color="${TILE_A}"/>
                <item android:offset="1" android:color="${TILE_B}"/>
            </gradient>
        </aapt:attr>
    </path>`),
);
const vecRing = (cx, r, w, color) =>
  SEGMENTS.map((s) => `    <path android:pathData="${arc(cx, cx, r, s.from + GAP / 2, s.to - GAP / 2)}" android:strokeColor="${color || s.color}" android:strokeWidth="${w}" android:fillColor="#00000000"/>`).join('\n');
writeFileSync(join(res, 'drawable/ic_launcher_mono.xml'), vec(vecRing(54, 19.4, 10.9, '#FFFFFFFF')));
writeFileSync(join(res, 'drawable/ic_stat_smartbudget.xml'), vec(vecRing(12, 7, 3.4, '#FFFFFFFF'), 24));
for (const name of ['ic_launcher', 'ic_launcher_round']) {
  writeFileSync(
    join(res, `mipmap-anydpi-v26/${name}.xml`),
    `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@drawable/ic_launcher_bg"/>
    <foreground android:drawable="@mipmap/ic_launcher_foreground"/>
    <monochrome android:drawable="@drawable/ic_launcher_mono"/>
</adaptive-icon>
`,
  );
}
writeFileSync(join(res, 'values/ic_launcher_background.xml'), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">${TILE_B}</color>\n</resources>\n`);

// ---------- splash screens (keep each existing size) ----------
for (const dir of readdirSync(res)) {
  if (!dir.startsWith('drawable')) continue;
  const file = join(res, dir, 'splash.png');
  try {
    statSync(file);
  } catch {
    continue;
  }
  const meta = await sharp(file).metadata();
  const w = meta.width;
  const h = meta.height;
  const s = Math.round(Math.min(w, h) * 0.34);
  const mark = await sharp(Buffer.from(svg({ bg: false, size: s }))).resize(s, s).png().toBuffer();
  await sharp({ create: { width: w, height: h, channels: 4, background: TILE_B } })
    .composite([{ input: mark, left: Math.round((w - s) / 2), top: Math.round((h - s) / 2) }])
    .png({ compressionLevel: 9 })
    .toFile(file + '.tmp');
  const { renameSync } = await import('node:fs');
  renameSync(file + '.tmp', file);
}

console.log('Icônes générées.');
