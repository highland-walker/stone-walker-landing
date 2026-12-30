import { test } from 'node:test';
import assert from 'node:assert/strict';
import { OrganizationGrantRequired, spaceClient, verifyPublication } from '../migration/bootstrap.ts';
import { records } from '../migration/records.ts';
import { demo } from '../src/lib/demo.ts';
const cfg = { space: 'test-space', environment: 'master', region: 'us', token: 'fake-management' };

test('permission failures and conflicting models stop before any writes', async () => {
  let writes = 0;
  const refused: typeof fetch = async (_url, init) => {
    if (init?.method !== 'GET') writes++;
    return Response.json({ sys: { id: 'OrganizationAccessGrantRequired' } }, { status: 401 });
  };
  await assert.rejects(spaceClient(cfg, refused).inspect(), (error) => {
    assert(error instanceof OrganizationGrantRequired);
    assert.match(error.message, /OrganizationAccessGrantRequired for test-space/);
    assert.match(error.message, /account\/profile\/cma_tokens/);
    assert.match(error.message, /Authorize access/);
    assert(!error.message.includes(cfg.token));
    return true;
  });
  const invalid: typeof fetch = async () =>
    Response.json({ sys: { id: 'AccessTokenInvalid' } }, { status: 401 });
  await assert.rejects(spaceClient(cfg, invalid).inspect(), (error) => {
    assert(error instanceof Error && !(error instanceof OrganizationGrantRequired));
    assert.match(error.message, /AccessTokenInvalid/);
    return true;
  });
  const conflict: typeof fetch = async (url, init) => {
    if (init?.method !== 'GET') writes++;
    const path = new URL(String(url)).pathname;
    if (path.endsWith('/test-space')) return Response.json({ name: 'Test', sys: { id: cfg.space } });
    const items = path.endsWith('/content_types')
      ? [{ sys: { id: 'blogPost', publishedVersion: 1 }, fields: [] }]
      : [];
    return Response.json({ total: items.length, items });
  };
  await assert.rejects(spaceClient(cfg, conflict).inspect(), /incompatible content type blogPost/);
  assert.equal(writes, 0);
});

test('setup creates a dedicated delivery key for one environment and reuses it', async () => {
  const keys: unknown[] = [];
  const api: typeof fetch = async (url, init) => {
    assert.equal(new URL(String(url)).pathname, '/spaces/test-space/api_keys');
    if (init?.method === 'GET') return Response.json({ items: keys, total: keys.length });
    const data = JSON.parse(String(init?.body));
    assert.deepEqual(data.environments, [
      { sys: { type: 'Link', linkType: 'Environment', id: 'master' } },
    ]);
    keys.push({ ...data, accessToken: 'fake-read-only' });
    return Response.json(keys[0]);
  };
  const client = spaceClient(cfg, api);
  assert.equal(await client.deliveryKey(), 'fake-read-only');
  assert.equal(await client.deliveryKey(), 'fake-read-only');
  assert.equal(keys.length, 1);
});

test('the setup verification requires the migrated slugs to be publicly readable', async () => {
  let hide = false;
  const request: typeof fetch = async (input) => {
    const type = new URL(String(input)).searchParams.get('content_type');
    const items = records()
      .filter((r) => r.type === type && (!hide || r.id !== 'sw-post-370'))
      .map((r) => ({ sys: { id: r.id }, fields: r.fields }));
    const Asset = demo.assets.map(({ id, width, height, url, alt }) => ({
      sys: { id },
      fields: {
        title: alt,
        file: { url: '//images.example.com' + url, details: { image: { width, height } } },
      },
    }));
    return Response.json({ items, total: items.length, includes: { Asset } });
  };
  const delivery = { ...cfg, token: 'fake-read-only' };
  assert.equal((await verifyPublication(delivery, request, 1)).posts, 12);
  hide = true;
  await assert.rejects(verifyPublication(delivery, request, 1), /Missing published WordPress posts/);
});
