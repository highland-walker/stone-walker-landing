import { validate, type Photo } from './schema.ts';

export type Config = { space?: string; environment?: string; region?: string; token?: string };
export function endpoints(config: Config) {
  const { space, environment = 'master', region = 'us' } = config;
  if (!space || !/^[\w-]+$/.test(space) || !/^[\w-]+$/.test(environment))
    throw Error('Set CONTENTFUL_SPACE_ID and CONTENTFUL_ENVIRONMENT');
  if (region !== 'us' && region !== 'eu') throw Error('CONTENTFUL_REGION must be us or eu');
  const host = region === 'eu' ? 'eu.contentful.com' : 'contentful.com';
  const path = '/spaces/' + space + '/environments/' + environment;
  return {
    delivery: 'https://cdn.' + host + path,
    management: 'https://api.' + host + path,
    uploads: 'https://upload.' + host + '/spaces/' + space,
  };
}

type Entry = { sys: { id: string }; fields: Record<string, unknown> };
type Asset = {
  sys: { id: string };
  fields: {
    title: string;
    description?: string;
    file: { url: string; details: { image: { width: number; height: number } } };
  };
};
type Page = { total: number; items: Entry[]; includes?: { Asset?: Asset[] } };

function normalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalize);
  if (value && typeof value === 'object' && 'sys' in value) {
    const sys = value.sys as { linkType: string; id: string };
    if (sys.linkType === 'Asset') return sys.id;
  }
  return value;
}
export async function fetchContent(config: Config, request = fetch) {
  if (!config.token) throw Error('Set CONTENTFUL_DELIVERY_TOKEN to build with Contentful');
  const { delivery } = endpoints(config);
  const assets = new Map<string, Photo>();
  async function entries(type: string) {
    const result: Record<string, unknown>[] = [];
    let total = 0;
    do {
      const url = new URL(delivery + '/entries');
      url.search = new URLSearchParams({
        content_type: type,
        include: '1',
        order: 'sys.id',
        limit: '100',
        skip: String(result.length),
      }).toString();
      const response = await request(url, { headers: { Authorization: 'Bearer ' + config.token } });
      if (!response.ok) throw Error('Contentful ' + type + ' failed (' + response.status + ')');
      const page: Page = await response.json();
      total = page.total;
      for (const { sys, fields } of page.includes?.Asset ?? []) {
        const { url, details } = fields.file;
        assets.set(sys.id, {
          id: sys.id,
          alt: fields.description || fields.title,
          url: url.startsWith('//') ? 'https:' + url : url,
          ...details.image,
        });
      }
      for (const { fields } of page.items)
        result.push(Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, normalize(v)])));
      if (!page.items.length && result.length < total)
        throw Error('Incomplete Contentful response for ' + type);
    } while (result.length < total);
    return result;
  }
  async function single(type: string) {
    const rows = await entries(type);
    if (rows.length !== 1) throw Error('Publish exactly one ' + type + ' entry');
    return rows[0];
  }
  const [settings, homepage, activities, gallery, legal, posts] = await Promise.all([
    single('siteSettings'),
    single('homepage'),
    entries('activity'),
    single('gallery'),
    entries('legalPage'),
    entries('blogPost'),
  ]);
  return validate({
    settings,
    homepage,
    activities,
    gallery,
    legal,
    posts,
    assets: [...assets.values()],
  });
}
