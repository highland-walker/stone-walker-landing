import { readFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';
import { demo } from '../src/lib/demo.ts';
import model from '../content-model.json' with { type: 'json' };

export function records() {
  const results: { type: string; id: string; fields: Record<string, unknown> }[] = [];
  function add(type: string, id: string, fields: Record<string, unknown>) {
    const definition = model.contentTypes.find((t) => t.sys.id === type);
    assert(definition);
    for (const field of definition.fields)
      if (field.required) assert(field.id in fields, 'Missing ' + field.id);
    const link = (id: unknown) => ({ sys: { type: 'Link', linkType: 'Asset', id } });
    const values = Object.entries(fields).map(([name, value]) => {
      const field = definition.fields.find((f) => f.id === name);
      assert(field, 'Unknown ' + type + ' field ' + name);
      if (field.type === 'Link') return [name, link(value)];
      if (field.type === 'Array') return [name, (value as string[]).map(link)];
      return [name, value];
    });
    results.push({ type, id: 'sw-' + id, fields: Object.fromEntries(values) });
  }
  add('siteSettings', 'settings', demo.settings);
  add('homepage', 'home', demo.homepage);
  for (const item of demo.activities) add('activity', 'activity-' + item.order, item);
  add('gallery', 'gallery', demo.gallery);
  for (const item of demo.legal) add('legalPage', item.slug, item);
  for (const item of demo.posts) add('blogPost', 'post-' + item.wpId, item);
  return results;
}

export async function validateExport() {
  const rows = records();
  assert.equal(new Set(rows.map((r) => r.id)).size, rows.length);
  assert.deepEqual(
    demo.posts.map((p) => p.wpId),
    [370, 363, 364, 332, 336, 337, 342, 350, 353, 354, 361, 362],
  );
  assert.equal(demo.gallery.images.length, 8);
  const dump = JSON.stringify(demo);
  assert.doesNotMatch(
    dump,
    /wp-content|wp\.stone-walker\.de|\[\/?su_table\]|<iframe|_elementor_data|post_password/i,
  );
  assert.equal(dump.match(/https:\/\/youtu\.be\//g)?.length, 7);
  assert.equal(dump.match(/"nodeType":"table-row"/g)?.length, 9);
  for (const image of demo.assets) {
    const file = await readFile('public' + image.url);
    assert.equal(file.toString('ascii', 8, 12), 'WEBP');
  }
  return {
    types: model.contentTypes.length,
    assets: demo.assets.length,
    entries: rows.length,
    posts: demo.posts.length,
    gallery: demo.gallery.images.length,
  };
}
