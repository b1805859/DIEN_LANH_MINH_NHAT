import { readdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import sharp from 'sharp';

// Regenerate after replacing public bitmap assets; never resample the originals.
const root = fileURLToPath(new URL('../apps/web/public/', import.meta.url));
const dimensions = {};
async function scan(directory) {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) await scan(file);
    else if (/\.(webp|png|jpe?g)$/i.test(entry.name)) {
      const metadata = await sharp(file).metadata();
      const { width, height } = metadata.autoOrient ?? metadata;
      if (width && height) dimensions['/' + path.relative(root, file).split(path.sep).join('/')] = [width, height];
    }
  }
}
await scan(path.join(root, 'images'));
const sorted = Object.fromEntries(Object.entries(dimensions).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(new URL('../apps/web/lib/public-image-dimensions.json', import.meta.url), JSON.stringify(sorted, null, 2) + '\n');
console.log(`Recorded ${Object.keys(sorted).length} public image dimensions.`);
