import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import posts from '../src/data/demo/posts.json' with { type: 'json' };

const origin = process.env.TEST_URL || 'http://localhost:4321/';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const errors = [];
try {
  const page = await browser.newPage({ baseURL: origin, reducedMotion: 'reduce' });
  page.setDefaultTimeout(5000);
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400 && !r.url().includes('missing-page')) errors.push(r.status() + ' ' + r.url());
  });
  await page.route('https://www.youtube-nocookie.com/**', (r) =>
    r.fulfill({ contentType: 'text/html', body: 'Video player' }),
  );
  const width = async (w) => page.setViewportSize({ width: w, height: 850 });
  async function visit(name) {
    const res = await page.goto('./' + name);
    assert.equal(res.status(), 200);
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.locator('h1').count(), 1);
    assert.equal(await page.locator('link[rel="canonical"]').count(), 1);
    assert(
      await page
        .locator('script[type="application/ld+json"]')
        .evaluate((e) => JSON.parse(e.textContent)['@type']),
    );
    await fits();
  }
  async function fits() {
    const extra = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    assert(extra <= 1, page.url() + ' overflows by ' + extra + 'px at ' + page.viewportSize().width);
  }
  await visit('');
  for (const w of [1440, 1024, 981, 820, 721, 680, 390, 320]) {
    await width(w);
    await fits();
  }
  await width(390);
  const toggle = page.locator('.menu-toggle');
  await toggle.click();
  assert(await page.locator('nav').isVisible());
  await page.keyboard.press('Escape');
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await toggle.click();
  await page.locator('nav a[href$="#verein"]').click();
  assert(page.url().endsWith('#verein'));
  assert(!(await page.locator('nav').isVisible()));
  await page.locator('.slide-control button').last().click();
  assert.equal(await page.locator('.counter span').textContent(), '02');
  await page.locator('.photogrid a').first().click();
  await page.keyboard.press('ArrowLeft');
  assert.match(await page.locator('dialog figcaption').textContent(), /8 \/ 8/);
  await page.keyboard.press('Escape');
  assert(!(await page.locator('dialog').isVisible()));
  assert(await page.evaluate(() => document.activeElement === document.querySelector('.photogrid a')));
  await page.evaluate(() =>
    Promise.all(
      Array.from(document.images, (img) => {
        img.loading = 'eager';
        return img.decode();
      }),
    ),
  );
  await visit('blog/');
  assert.equal(await page.locator('.posts article:visible').count(), 9);
  await page.getByText('Mehr laden', { exact: true }).click();
  assert.equal(await page.locator('.posts article:visible').count(), 12);
  await page.reload();
  assert.equal(await page.locator('.posts article:visible').count(), 12);
  await page.goBack();
  assert.equal(await page.locator('.posts article:visible').count(), 9);
  await width(320);
  for (const post of posts) {
    await visit(post.slug + '/');
    assert.equal(await page.locator('h1').textContent(), post.title);
    assert.equal(await page.locator('time').getAttribute('datetime'), post.publishDate);
    if (post.wpId === 363) assert.equal(await page.locator('table tr').count(), 9);
    if ([332, 342].includes(post.wpId)) {
      assert.equal(await page.locator('.video').count(), post.wpId === 342 ? 6 : 1);
      assert.equal(await page.locator('iframe').count(), 0);
      await page.locator('.video').first().click();
      assert.match(
        await page.locator('iframe').getAttribute('src'),
        /^https:\/\/www\.youtube-nocookie\.com\/embed\//,
      );
    }
  }
  await visit('impressum/');
  assert((await page.locator('.rich a[href^="mailto:"]').count()) >= 2);
  assert.equal((await page.goto('./missing-page/')).status(), 404);
  assert.deepEqual(errors, []);
  console.log(
    'Passed responsive layout, menu, hero, gallery, archive, 12 posts, videos, table, Impressum and 404.',
  );
} finally {
  await browser.close();
}
