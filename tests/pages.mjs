// Run after the production build, before publishing any Pages artifact.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const {
  CONTENTFUL_DELIVERY_TOKEN: token,
  CONTENTFUL_SPACE_ID: space,
  SITE_URL,
  BASE_PATH,
} = process.env;
assert(token && space && SITE_URL, 'Set the Contentful delivery credentials and SITE_URL');
const out = process.argv[2] || 'dist';
const base = new URL((BASE_PATH || '/').replace(/\/+$/, '') + '/', SITE_URL);
const files = readdirSync(out, { recursive: true, withFileTypes: true }).filter((f) => f.isFile());
const imageHosts = new Set(['images.ctfassets.net', 'images.eu.ctfassets.net']);
let pages = 0;
const images = new Set();
for (const file of files) {
  const name = join(file.parentPath, file.name);
  const bytes = readFileSync(name);
  assert(!bytes.includes(token), 'Delivery credential found in the build. Refusing deployment.');
  if (!file.name.endsWith('.html')) continue;
  const html = bytes.toString();
  if (html.includes('<h1')) pages++;
  assert(html.includes('rel="canonical" href="' + base.href), 'Check canonical URL in ' + name);
  for (const [, value] of html.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
    const link = new URL(value, base);
    assert(
      link.origin === base.origin && link.pathname.startsWith(base.pathname),
      'Check URL base in ' + name,
    );
    const target = link.pathname.slice(base.pathname.length);
    assert(
      existsSync(join(out, target, link.pathname.endsWith('/') ? 'index.html' : '')),
      'Broken link in ' + name,
    );
  }
  for (const [, value] of html.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
    const url = new URL(value, base);
    assert(
      url.protocol === 'https:' &&
        imageHosts.has(url.hostname) &&
        url.pathname.startsWith('/' + space + '/'),
      'Expected a published Contentful image in ' + name,
    );
    images.add(value);
  }
}
assert(pages > 0 && images.size > 0, 'No Contentful pages or images in artifact');
assert(!existsSync(join(out, 'images', 'sw-media-143.webp')), 'Local demo images found in artifact');
console.log('Verified ' + pages + ' pages and ' + images.size + ' Contentful images for ' + base.href);
