import { readFile, mkdir, writeFile, realpath } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { homedir } from 'node:os';
import sharp from 'sharp';

const root = await realpath(
  process.env.WP_UPLOADS || resolve(homedir(), 'Documents/wordpress/NEW/StoneWalker/wp-content/uploads'),
);
const manifest = JSON.parse(await readFile('.migration/media.json', 'utf8'));
await mkdir('public/images', { recursive: true });
const assets = [];
for (const { id, alt, file } of manifest) {
  const path = await realpath(resolve(root, file));
  if (!path.startsWith(root + sep) || !/\.(?:png|webp|jpe?g)$/i.test(path))
    throw Error('Invalid attachment path');
  const url = '/images/' + id + '.webp';
  const { width, height } = await sharp(path)
    .autoOrient()
    .resize({ width: 1600, withoutEnlargement: true })
    .webp({ quality: id === 'sw-media-143' ? 92 : 84, lossless: id === 'sw-media-131' })
    .toFile('public' + url);
  assets.push({ id, alt, url, width, height });
}
await writeFile('src/data/demo/assets.json', JSON.stringify(assets, null, 2) + '\n');
console.log('Optimized', assets.length, 'local images.');
