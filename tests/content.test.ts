import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demo } from '../src/lib/demo.ts';
import { validate } from '../src/lib/schema.ts';
import { fetchContent, endpoints } from '../src/lib/contentful.ts';
import { records, validateExport } from '../migration/records.ts';
import { importSite } from '../migration/management.ts';

const config = { space: 'test-space', environment: 'demo', region: 'eu', token: 'test-token' };
test('only the 12 published posts and expected media are exported', async () => {
  const counts = await validateExport();
  assert.equal(counts.entries, 19);
  assert.equal(counts.posts, 12);
  assert.equal(counts.gallery, 8);
  assert.equal(demo.posts[0].slug, 'vii-brandenburger-highland-games');
  assert.equal(demo.posts.at(-1)?.publishDate.slice(0, 10), '2010-07-29');
});

test('incomplete CMS settings and corrupt data fail closed', async () => {
  await assert.rejects(fetchContent({}), /DELIVERY_TOKEN/);
  await assert.rejects(fetchContent({ token: 'x' }), /SPACE_ID/);
  await assert.rejects(
    fetchContent(config, async () => new Response(null, { status: 401 })),
    /401/,
  );
  assert.throws(() => endpoints({ ...config, region: 'other' }));
  assert.throws(() => validate({ ...demo, assets: [] }), /Missing published image/);
  assert.throws(() => validate({ ...demo, posts: [...demo.posts, demo.posts[0]] }), /Duplicate/);
});

test('Delivery API pagination and linked media return the same site as demo mode', async () => {
  const mock: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://cdn.eu.contentful.com');
    assert.equal(new Headers(init?.headers).get('authorization'), 'Bearer test-token');
    const rows = records()
      .filter((r) => r.type === url.searchParams.get('content_type'))
      .reverse();
    const skip = Number(url.searchParams.get('skip'));
    const items = rows.slice(skip, skip + 4).map(({ id, fields }) => ({ sys: { id }, fields }));
    const Asset = demo.assets.map(({ id, alt, width, height, url }) => ({
      sys: { id },
      fields: {
        description: alt,
        file: { url: '//images.example.com' + url, details: { image: { width, height } } },
      },
    }));
    return Response.json({ total: rows.length, items, includes: { Asset } });
  };
  const received = await fetchContent(config, mock);
  assert.deepEqual(received, {
    ...demo,
    assets: demo.assets.map((a) => ({ ...a, url: 'https://images.example.com' + a.url })),
  });
});

test('management import creates drafts, publishes only on request, and is repeatable', async () => {
  type Entity = {
    sys: {
      id: string;
      version: number;
      publishedVersion?: number;
      contentType?: { sys: { id: string } };
    };
    fields: Record<string, Record<string, unknown>>;
  };
  const objects = new Map<string, Entity>();
  let writes = 0,
    uploads = 0;
  const mock: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname.split('/environments/demo')[1];
    const headers = new Headers(init?.headers);
    assert.equal(headers.get('Authorization'), 'Bearer test-token');
    if (url.hostname === 'upload.eu.contentful.com') {
      assert.equal(init?.method, 'POST');
      assert.equal(headers.get('content-type'), 'application/octet-stream');
      return Response.json({ sys: { id: 'file-' + ++uploads } });
    }
    assert.equal(url.hostname, 'api.eu.contentful.com');
    if (path === '/locales') return Response.json({ items: [{ code: 'de-DE', default: true }] });
    if (init?.method === 'GET') {
      return objects.has(path) ? Response.json(objects.get(path)) : new Response(null, { status: 404 });
    }
    writes++;
    if (path.endsWith('/published')) {
      const entity = objects.get(path.slice(0, -10))!;
      assert.equal(headers.get('X-Contentful-Version'), String(entity.sys.version));
      entity.sys.publishedVersion = entity.sys.version++;
      return Response.json(entity);
    }
    const entity = JSON.parse(String(init?.body)) as Entity;
    const id = path.split('/').pop()!;
    entity.sys = { id, version: 1 };
    if (path.startsWith('/entries/'))
      entity.sys.contentType = { sys: { id: headers.get('X-Contentful-Content-Type')! } };
    if (path.startsWith('/assets/')) {
      const file = entity.fields.file['de-DE'] as { uploadFrom: unknown; url?: string };
      assert(file.uploadFrom);
      file.url = '//images.example.com/' + id;
    }
    objects.set(path, entity);
    return Response.json(entity);
  };
  const count = demo.assets.length + records().length;
  assert.deepEqual(await importSite(config, false, mock), {
    locale: 'de-DE',
    created: count,
    published: 0,
    skipped: 0,
  });
  assert.equal(uploads, demo.assets.length);
  assert.equal((await importSite(config, true, mock)).published, count);
  const before = writes;
  assert.equal((await importSite(config, true, mock)).skipped, count);
  assert.equal(writes, before);
  assert.equal(uploads, demo.assets.length);
});
