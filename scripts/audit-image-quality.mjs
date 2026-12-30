// Run with the web server running: node scripts/audit-image-quality.mjs [base URL]
import { readFile } from 'node:fs/promises';
import { chromium } from 'playwright';

const origin = process.argv[2] || 'http://127.0.0.1:3000';
const dimensions = JSON.parse(await readFile(new URL('../apps/web/lib/public-image-dimensions.json', import.meta.url)));
const routes = [
  '/', '/services', '/services/sua-may-giat', '/contact', '/faq',
  '/blog', '/blog/category/may-lanh', '/blog/bao-lau-nen-ve-sinh-may-lanh-mot-lan',
];
const screens = [
  [320, 640, 2], [375, 812, 2], [414, 896, 3], [600, 960, 2], [680, 960, 2],
  [681, 960, 1], [768, 1024, 2], [900, 414, 2], [1024, 768, 1], [1080, 810, 2],
  [1440, 900, 2], [1920, 1080, 1], [2560, 1440, 2],
];
const failures = [];
const sourceLimits = new Set();
let checked = 0;

// Skip the 3D scene while checking the page photos.
const browser = await chromium.launch({ args: ['--disable-webgl'] });
try {
  for (const route of routes) {
    for (const [width, height, dpr] of screens) {
      // Fresh contexts prevent a cached desktop candidate masking a small-screen regression.
      const page = await browser.newPage({
        viewport: { width, height }, deviceScaleFactor: dpr, reducedMotion: 'reduce',
      });
      const key = route + ' ' + width + 'px @' + dpr + 'x';
      const response = await page.goto(new URL(route, origin).href, { waitUntil: 'domcontentloaded' });
      if (!response.ok()) throw new Error(key + ' HTTP ' + response.status());
      const { overflow, images } = await page.evaluate(async () => {
        const visible = Array.from(document.images).filter(img => img.clientWidth && !img.src.endsWith('.svg'));
        const images = await Promise.all(visible.map(async img => {
          img.loading = 'eager';
          await img.decode();
          // naturalWidth on an img with srcset is density-corrected. Decode the
          // selected resource by itself to measure its actual pixel dimensions.
          const bitmap = new Image();
          bitmap.src = img.currentSrc;
          await bitmap.decode();
          const url = new URL(bitmap.src);
          return {
            src: (url.searchParams.get('url') || url.pathname).split('?')[0],
            width: img.clientWidth, height: img.clientHeight, fit: getComputedStyle(img).objectFit,
            pixels: bitmap.naturalWidth, aspect: bitmap.naturalWidth / bitmap.naturalHeight,
          };
        }));
        return { overflow: document.documentElement.scrollWidth > innerWidth, images };
      });
      if (overflow) failures.push(key + ' horizontal overflow');
      if (!images.some(img => img.src.startsWith('/images/') && !img.src.startsWith('/images/chat/'))) {
        failures.push(key + ' missing page photos');
      }
      for (const img of images) {
        const [nativeWidth, nativeHeight] = dimensions[img.src] ?? [];
        const aspect = nativeWidth ? nativeWidth / nativeHeight : img.aspect;
        const painted = img.fit === 'cover' ? Math.max(img.width, img.height * aspect) : img.width;
        const needed = Math.round(painted * dpr);
        if (needed > nativeWidth) sourceLimits.add(img.src);
        // Allow fractional layout rounding, but fail if a larger source was available.
        if (img.pixels + 2 * dpr < Math.min(needed, nativeWidth ?? Infinity)) {
          failures.push(`${key} ${img.src} got ${img.pixels}px, needs ${needed}px`);
        }
        checked++;
      }
      await page.close();
    }
    console.log(route, 'checked at', screens.length, 'screen sizes');
  }
} finally {
  await browser.close();
}
console.log(checked, 'image checks,', failures.length, 'failures');
console.log('Limited by source resolution on at least one screen:', [...sourceLimits]);
if (failures.length) {
  console.error(failures);
  process.exitCode = 1;
}
