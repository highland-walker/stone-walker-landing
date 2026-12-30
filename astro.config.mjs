import { defineConfig } from 'astro/config';
import tailwindcss from '@tailwindcss/vite';
import sitemap from '@astrojs/sitemap';
import { loadEnvFile } from 'node:process';

try {
  loadEnvFile('.env');
} catch (e) {
  if (e.code !== 'ENOENT') throw e;
}
const base = (process.env.BASE_PATH || '/').replace(/\/+$/, '') + '/';
const aliases = ['/intro/', '/elementor-7/', '/e-landing-page/elementor-landingpage-55/'];

export default defineConfig({
  site: process.env.SITE_URL || 'https://www.stone-walker.de',
  base,
  output: 'static',
  // public/images contains the offline WordPress demo. Production reads CMS assets directly.
  publicDir: process.env.CONTENT_SOURCE === 'contentful' ? './public-live' : './public',
  trailingSlash: 'always',
  devToolbar: { enabled: false },
  vite: { plugins: [tailwindcss()], server: { watch: { ignored: ['**/.migration/**'] } } },
  integrations: [sitemap({ filter: (url) => !aliases.some((alias) => url.endsWith(alias)) })],
  redirects: Object.fromEntries(aliases.map((alias) => [alias, base])),
});
