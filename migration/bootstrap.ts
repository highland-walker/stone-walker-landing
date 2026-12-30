import { setTimeout as delay } from 'node:timers/promises';
import { endpoints, fetchContent, type Config } from '../src/lib/contentful.ts';
import { demo } from '../src/lib/demo.ts';
import model from '../content-model.json' with { type: 'json' };
import { records } from './records.ts';

type Page<T> = { total: number; items: T[] };
type Item = { sys: { id: string; contentType?: { sys: { id: string } }; publishedVersion?: number } };
type Type = Item & { fields: { id: string; type: string }[] };
type Key = { name: string; accessToken: string; environments?: Item[] };

export class OrganizationGrantRequired extends Error {
  constructor(space: string) {
    super(
      'Contentful 401 OrganizationAccessGrantRequired for ' +
        space +
        '\nOpen https://app.contentful.com/account/profile/cma_tokens and find this token.' +
        '\nChoose “Authorize access” for the organization that owns the space.' +
        '\nIf the organization is missing, check your account and membership with its administrator.',
    );
  }
}

export function spaceClient(config: Config, request = fetch) {
  const { management } = endpoints(config);
  const base = management.split('/environments/')[0];
  const environmentId = config.environment || 'master';
  const environment = '/environments/' + environmentId;
  if (!config.token)
    throw Error(
      'Run npm run cms:connect with access to the Stone Walker space or provide CONTENTFUL_MANAGEMENT_TOKEN locally.',
    );
  async function api<T>(path: string, body?: unknown): Promise<T> {
    const res = await request(base + path, {
      method: body ? 'POST' : 'GET',
      redirect: 'error',
      headers: {
        Authorization: 'Bearer ' + config.token,
        'Content-Type': 'application/vnd.contentful.management.v1+json',
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!res.ok) {
      const reason = await res.json().catch(() => ({}));
      if (res.status === 401 && reason.sys?.id === 'OrganizationAccessGrantRequired') {
        throw new OrganizationGrantRequired(config.space!);
      }
      throw Error(
        'Contentful ' +
          res.status +
          ' ' +
          (reason.sys?.id ?? '') +
          ' for ' +
          config.space +
          path +
          ([401, 403].includes(res.status)
            ? '. Run npm run cms:connect with a token for this organization.'
            : ''),
      );
    }
    return res.json();
  }
  async function list<T>(path: string) {
    const result: T[] = [];
    for (;;) {
      const page = await api<Page<T>>(path + '?limit=100&skip=' + result.length);
      result.push(...page.items);
      if (result.length >= page.total) return result;
      if (!page.items.length) throw Error('Incomplete collection ' + path);
    }
  }
  return {
    async inspect() {
      const space = await api<{ sys: { id: string }; name: string }>('');
      if (space.sys.id !== config.space) throw Error('Unexpected Contentful space');
      const types = await list<Type>(environment + '/content_types');
      const entries = await list<Item>(environment + '/entries');
      const assets = await list<Item>(environment + '/assets');
      const expected = records();
      for (const { sys, fields } of model.contentTypes) {
        const existing = types.find((t) => t.sys.id === sys.id);
        if (
          existing &&
          (!existing.sys.publishedVersion ||
            fields.some((f) => !existing.fields.some((g) => g.id === f.id && g.type === f.type)))
        ) {
          throw Error('Check incompatible content type ' + sys.id + ' before importing.');
        }
      }
      for (const { sys } of entries) {
        const known = expected.find((row) => row.id === sys.id);
        const type = sys.contentType?.sys.id;
        if (known && known.type !== type) throw Error('Entry ID already in use: ' + sys.id);
        if (!known && ['siteSettings', 'homepage', 'gallery'].includes(type ?? ''))
          throw Error('Existing ' + type + ' requires manual mapping.');
      }
      return {
        space: space.name,
        environment: environmentId,
        types: types.length,
        entries: entries.length,
        assets: assets.length,
      };
    },
    async deliveryKey() {
      const name = 'Stone Walker website (' + environmentId + ')';
      const keys = await list<Key>('/api_keys');
      const existing = keys.find((k) => k.name === name);
      if (existing) {
        if (existing.environments?.length !== 1 || existing.environments[0].sys.id !== environmentId)
          throw Error('Review the existing delivery key permissions for ' + name);
        return existing.accessToken;
      }
      const key = await api<Key>('/api_keys', {
        name,
        description: 'Published content for the Stone Walker Astro website',
        environments: [{ sys: { type: 'Link', linkType: 'Environment', id: environmentId } }],
      });
      return key.accessToken;
    },
  };
}

// Wait for new publications and delivery keys to reach the CDN before deployment.
export async function verifyPublication(config: Config, request = fetch, attempts = 8) {
  for (let i = 1; ; i++) {
    try {
      const current = await fetchContent(config, request);
      const slugs = new Set(current.posts.map((p) => p.slug));
      const missing = demo.posts.filter((p) => !slugs.has(p.slug));
      if (missing.length)
        throw Error('Missing published WordPress posts: ' + missing.map((p) => p.slug).join(', '));
      return {
        posts: current.posts.length,
        assets: current.assets.length,
        activities: current.activities.length,
        gallery: current.gallery.images.length,
      };
    } catch (e) {
      if (i >= attempts) throw e;
      await delay(3000);
    }
  }
}
