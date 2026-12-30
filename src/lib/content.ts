import { fetchContent } from './contentful.ts';
import type { Site } from './schema.ts';
const env = import.meta.env;
const source = env.CONTENT_SOURCE || 'demo';
if (!['demo', 'contentful'].includes(source)) throw Error('CONTENT_SOURCE must be demo or contentful');
export const site: Site =
  source === 'demo'
    ? (await import('./demo.ts')).demo
    : await fetchContent({
        space: env.CONTENTFUL_SPACE_ID,
        environment: env.CONTENTFUL_ENVIRONMENT || 'master',
        region: env.CONTENTFUL_REGION || 'us',
        token: env.CONTENTFUL_DELIVERY_TOKEN,
      });
export const path = (link: string) =>
  link.startsWith('/') ? env.BASE_URL.replace(/\/$/, '') + link : link;
export function photo(id: string) {
  const item = site.assets.find((asset) => asset.id === id);
  if (!item) throw Error('Unknown image ' + id);
  return { ...item, url: path(item.url) };
}
export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('de-DE', { dateStyle: 'long', timeZone: 'Europe/Berlin' }).format(
    new Date(date),
  );
