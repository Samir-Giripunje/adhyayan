// The desktop app's icons, drawn from the app's logo (the four strata lines on the night tile, as in index.html's
// favicon and app/main.js's Logo). Renders the SVG with Playwright's Chromium (already a devDependency) at every size
// the platforms ask for and writes them to electron/build/ (committed, so `npm run dist` does not need this):
//   icon.svg                 the source (macOS layout: the tile inset on a transparent 1024 canvas)
//   icon.icns                macOS, 16–1024 px (iconutil, macOS only)
//   icon.ico                 Windows, 16–256 px (PNG entries)
//   icon.png                 1024 px, and icons/<n>x<n>.png for Linux
// Usage: npm run icons
import { mkdirSync, writeFileSync, rmSync, readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tmpdir } from 'node:os';

const OUT = fileURLToPath(new URL('../electron/build/', import.meta.url));
const NIGHT = '#0E1220', LAMP = '#FFB547';

// `inset`: the tile's margin on the canvas, as a share of the side (macOS icons leave about 10%; Windows and Linux fill it).
export function logoSvg({ size = 1024, inset = 0.1 } = {}) {
  const m = size * inset, s = size - 2 * m, r = s * 0.225;
  const x0 = m + s * 0.25, x1 = m + s * 0.75, w = s * 0.085;
  const ys = [0.3125, 0.4375, 0.5625, 0.6875].map((f) => m + s * f);
  const shade = (i) => [1, 0.82, 0.64, 0.46][i];
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1A2140"/><stop offset="1" stop-color="${NIGHT}"/></linearGradient></defs>
  <rect x="${m}" y="${m}" width="${s}" height="${s}" rx="${r}" fill="url(#g)"/>
  ${ys.map((y, i) => `<path d="M${x0} ${y}H${x1}" stroke="${LAMP}" stroke-opacity="${shade(i)}" stroke-width="${w}" stroke-linecap="round"/>`).join('\n  ')}
</svg>
`;
}

// An .ico file holding PNG images (Windows Vista and later read these).
export function icoFrom(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); header.writeUInt16LE(1, 2); header.writeUInt16LE(pngs.length, 4);
  const dir = Buffer.alloc(16 * pngs.length);
  let offset = 6 + dir.length;
  pngs.forEach(({ size, data }, i) => {
    const o = i * 16;
    dir.writeUInt8(size >= 256 ? 0 : size, o); dir.writeUInt8(size >= 256 ? 0 : size, o + 1);
    dir.writeUInt8(0, o + 2); dir.writeUInt8(0, o + 3); dir.writeUInt16LE(1, o + 4); dir.writeUInt16LE(32, o + 6);
    dir.writeUInt32LE(data.length, o + 8); dir.writeUInt32LE(offset, o + 12);
    offset += data.length;
  });
  return Buffer.concat([header, dir, ...pngs.map((p) => p.data)]);
}

async function main() {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch();
  const page = await browser.newPage();
  const render = async (size, inset) => {
    await page.setViewportSize({ width: size, height: size });
    await page.setContent(`<html><body style="margin:0;background:transparent">${logoSvg({ size, inset })}</body></html>`);
    return page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: size, height: size } });
  };
  mkdirSync(join(OUT, 'icons'), { recursive: true });
  writeFileSync(join(OUT, 'icon.svg'), logoSvg());
  writeFileSync(join(OUT, 'icon.png'), await render(1024, 0.1));
  for (const n of [16, 32, 48, 64, 128, 256, 512, 1024]) writeFileSync(join(OUT, 'icons', `${n}x${n}.png`), await render(n, n <= 64 ? 0.02 : 0.06));
  writeFileSync(join(OUT, 'icon.ico'), icoFrom(await Promise.all([16, 24, 32, 48, 64, 128, 256].map(async (size) => ({ size, data: await render(size, size <= 64 ? 0.02 : 0.06) })))));
  if (process.platform === 'darwin') {
    const set = join(tmpdir(), `adhyayan-${process.pid}.iconset`);
    mkdirSync(set, { recursive: true });
    try {
      for (const n of [16, 32, 128, 256, 512]) {
        writeFileSync(join(set, `icon_${n}x${n}.png`), await render(n, 0.1));
        writeFileSync(join(set, `icon_${n}x${n}@2x.png`), await render(n * 2, 0.1));
      }
      execFileSync('iconutil', ['-c', 'icns', set, '-o', join(OUT, 'icon.icns')]);
    } finally { rmSync(set, { recursive: true, force: true }); }
  } else if (!existsSync(join(OUT, 'icon.icns'))) console.warn('icon.icns is made with iconutil, on a Mac; electron-builder can also make it from icon.png');
  await browser.close();
  console.log(`icons written to ${OUT}: icon.svg, icon.png, icon.icns, icon.ico, icons/ (${readFileSync(join(OUT, 'icon.ico')).length} bytes of .ico)`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) await main();
