import { readFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { demo } from '../src/lib/demo.ts';
import { endpoints, type Config } from '../src/lib/contentful.ts';
import model from '../content-model.json' with { type: 'json' };
import { records } from './records.ts';

type Resource = {
  sys: { id: string; version: number; publishedVersion?: number; contentType?: { sys: { id: string } } };
  fields: Record<string, Record<string, unknown>>;
};
type LocaleList = { items: { code: string; default: boolean }[] };
type Action = 'GET' | 'PUT' | 'POST';

export async function importSite(config: Config, publish: boolean, request = fetch) {
  if (!config.token) throw Error('Set CONTENTFUL_MANAGEMENT_TOKEN for local imports or use --dry-run');
  const { management, uploads } = endpoints(config);
  async function api<T>(
    path: string,
    method: Action = 'GET',
    data?: unknown,
    headers: Record<string, string> = {},
    optional = false,
  ): Promise<T> {
    const binary = data instanceof Uint8Array;
    for (let i = 0; i < 5; i++) {
      const res = await request((binary ? uploads : management) + path, {
        method,
        headers: {
          Authorization: 'Bearer ' + config.token,
          'Content-Type': binary
            ? 'application/octet-stream'
            : 'application/vnd.contentful.management.v1+json',
          ...headers,
        },
        body: binary ? new Uint8Array(data) : JSON.stringify(data),
      });
      if (res.status === 429) {
        await delay(1000 * (Number(res.headers.get('x-contentful-ratelimit-reset')) || 1));
        continue;
      }
      if (optional && res.status === 404) return null as T;
      if (!res.ok) {
        const reason = await res.json().catch(() => ({}));
        throw Error(
          method +
            ' ' +
            path +
            ' returned ' +
            res.status +
            ' ' +
            (reason.sys?.id ?? '') +
            ' ' +
            (reason.message ?? ''),
        );
      }
      const text = await res.text();
      return text ? JSON.parse(text) : (undefined as T);
    }
    throw Error('Contentful rate limit reached. Retry the import later.');
  }
  const lookup = (path: string) => api<Resource | null>(path, 'GET', undefined, {}, true);
  const version = (r: Resource) => ({ 'X-Contentful-Version': String(r.sys.version) });
  const activate = (path: string, r: Resource) => api(path + '/published', 'PUT', undefined, version(r));
  const locale = (await api<LocaleList>('/locales')).items.find((l) => l.default)?.code;
  if (!locale) throw Error('Default locale not found');
  const localize = (data: Record<string, unknown>) =>
    Object.fromEntries(Object.entries(data).map(([k, v]) => [k, { [locale]: v }]));
  const report = { locale, created: 0, published: 0, skipped: 0 };
  for (const { sys, ...definition } of model.contentTypes) {
    const path = '/content_types/' + sys.id;
    const existing = await api<{
      fields: { id: string; type: string }[];
      sys: { publishedVersion?: number };
    } | null>(path, 'GET', undefined, {}, true);
    if (existing) {
      if (
        !existing.sys.publishedVersion ||
        !definition.fields.every((f) => existing.fields.some((g) => g.id === f.id && g.type === f.type))
      ) {
        throw Error('Review incompatible or inactive content type ' + sys.id + ' before import');
      }
      continue;
    }
    const created = await api<Resource>(path, 'PUT', definition);
    await activate(path, created);
  }
  for (const asset of demo.assets) {
    const path = '/assets/' + asset.id;
    let item = await lookup(path);
    if (item?.sys.publishedVersion) {
      report.skipped++;
      continue;
    }
    const fileName = asset.id + '.webp';
    if (!item) {
      const upload = await api<Resource>('/uploads', 'POST', await readFile('public' + asset.url));
      const file = {
        fileName,
        contentType: 'image/webp',
        uploadFrom: { sys: { type: 'Link', linkType: 'Upload', id: upload.sys.id } },
      };
      item = await api<Resource>(path, 'PUT', {
        fields: localize({ title: asset.alt, description: asset.alt, file }),
      });
      report.created++;
    }
    const file = () => item!.fields.file[locale] as { url?: string; fileName: string };
    if (file().fileName !== fileName || item.fields.title[locale] !== asset.alt)
      throw Error('Asset conflict ' + asset.id);
    if (!file().url) {
      await api(path + '/files/' + locale + '/process', 'PUT', undefined, version(item));
      for (let i = 0; i < 30 && !file().url; i++) {
        await delay(1000);
        item = await api<Resource>(path);
      }
      if (!file().url) throw Error('Image processing timeout ' + asset.id);
    }
    if (publish) {
      await activate(path, item);
      report.published++;
    }
  }
  for (const row of records()) {
    const path = '/entries/' + row.id;
    const fields = localize(row.fields);
    let item = await lookup(path);
    if (item?.sys.publishedVersion) {
      report.skipped++;
      continue;
    }
    if (item) {
      if (item.sys.contentType?.sys.id !== row.type || !isDeepStrictEqual(item.fields, fields)) {
        throw Error(
          'Preserving edited draft ' + row.id + '. Review it in Contentful before continuing.',
        );
      }
    } else {
      item = await api<Resource>(path, 'PUT', { fields }, { 'X-Contentful-Content-Type': row.type });
      report.created++;
    }
    if (publish) {
      await activate(path, item);
      report.published++;
    }
  }
  return report;
}
