import assert from 'node:assert/strict';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const romans = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'];
const editions = [
  {file: 'sonnet-reader.html', long: true},
  {file: 'sonnet-reader-en.html', long: true},
  {file: 'sonnet-short.html', long: false},
  {file: 'sonnet-short-en.html', long: false}
];

const pageUrl = file => pathToFileURL(resolve(root, '.renders', file)).href;

async function openRegister(page) {
  const register = page.locator('#register');
  if (!(await register.evaluate(dialog => dialog.open))) {
    await page.locator('#settings').click();
    await page.locator('#open-book').click();
  }
  assert.equal(await register.evaluate(dialog => dialog.open), true);
}

async function closeRegister(page) {
  const register = page.locator('#register');
  if (await register.evaluate(dialog => dialog.open)) await page.keyboard.press('Escape');
}

async function assertBookmarkUsable(page, keep, viewport, edition) {
  const box = await keep.boundingBox();
  assert.ok(box, `${edition} bookmark control has a bounding box at ${viewport.width}x${viewport.height}`);
  assert.ok(box.x >= 0, `${edition} bookmark control is not left of the viewport`);
  assert.ok(box.y >= 0, `${edition} bookmark control is not above the viewport`);
  assert.ok(box.x + box.width <= viewport.width,
    `${edition} bookmark control is not right of the viewport`);
  assert.ok(box.y + box.height <= viewport.height,
    `${edition} bookmark control is not below the viewport`);
  await keep.click({trial: true});
  const hitCenter = await keep.evaluate((node, point) => {
    const hit = document.elementFromPoint(point.x, point.y);
    return hit === node || node.contains(hit);
  }, {x: box.x + box.width / 2, y: box.y + box.height / 2});
  assert.equal(hitCenter, true, `${edition} bookmark control is not covered at its center`);
}

async function selectChapter(page, register, chapters, index) {
  const [id, title] = chapters[index];
  const label = `${romans[index]} · ${title}`;
  const button = register.getByRole('button', {name: label, exact: true});
  assert.equal(await button.count(), 1, `chapter ${label} has one control`);
  const nav = register.locator('nav');
  const beforeTop = await nav.evaluate(node => node.scrollTop);
  const beforePageY = await page.evaluate(() => scrollY);
  await button.click();
  assert.equal(await register.evaluate(dialog => dialog.open), true, `chapter ${label} keeps the register open`);
  assert.equal(await page.evaluate(() => scrollY), beforePageY, `chapter ${label} does not move the page`);
  const afterTop = await nav.evaluate(node => node.scrollTop);
  return {id, beforeTop, afterTop};
}

async function exerciseEdition(browser, edition) {
  const page = await browser.newPage({viewport: {width: 1000, height: 800}});
  page.setDefaultTimeout(5_000);
  page.setDefaultNavigationTimeout(10_000);
  try {
    await page.goto(pageUrl(edition.file), {waitUntil: 'load'});
    await page.evaluate(() => scrollTo(0, Math.max(0, Math.min(400, document.documentElement.scrollHeight - innerHeight))));
    await openRegister(page);
    const register = page.locator('#register');

    if (edition.long) {
      const chapters = await register.evaluate(dialog => JSON.parse(dialog.dataset.chapters));
      assert.equal(chapters.length, 9, `${edition.file} exposes nine chapters`);
      const chapterButtons = register.locator('button[aria-label]');
      assert.equal(await chapterButtons.count(), 9, `${edition.file} exposes nine chapter buttons`);
      for (let index = 0; index < chapters.length; index++) {
        const [, title] = chapters[index];
        assert.equal(await chapterButtons.nth(index).getAttribute('aria-label'),
          `${romans[index]} · ${title}`, `${edition.file} maps chapter ${romans[index]}`);
        const [id] = chapters[index];
        const hasLink = await register.locator('nav a').evaluateAll((links, chapterId) =>
          links.some(link => link.getAttribute('href') === `#${chapterId}`), id);
        assert.equal(hasLink, true, `${edition.file} maps chapter ${romans[index]} to #${id}`);
      }

      const first = await selectChapter(page, register, chapters, 0);
      const fifth = await selectChapter(page, register, chapters, 4);
      assert.notEqual(fifth.afterTop, first.afterTop, `${edition.file} scrolls nav from I to V`);
      const ninth = await selectChapter(page, register, chapters, 8);
      assert.notEqual(ninth.afterTop, fifth.afterTop, `${edition.file} scrolls nav from V to IX`);

      const subsection = register.locator('nav a:visible').first();
      const href = await subsection.getAttribute('href');
      assert.match(href || '', /^#/);
      await subsection.click();
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(resolve)));
      assert.equal(await register.evaluate(dialog => dialog.open), false, `${edition.file} closes after a subsection link`);
      await openRegister(page);
      const current = register.locator('nav a[aria-current="location"]');
      assert.equal(await current.count(), 1, `${edition.file} returns with one current subsection`);
    } else {
      assert.equal(await register.locator('button[aria-label]').count(), 0,
        `${edition.file} keeps the short index mechanism`);
    }

    await register.locator('#keep').click();
    assert.equal(await register.locator('#forget').isVisible(), true, `${edition.file} saves a bookmark`);
    assert.match(await register.locator('#place-note').textContent(), /Saved|记下/);

    await closeRegister(page);
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight / 3));
    await openRegister(page);
    const current = register.locator('nav a[aria-current="location"]');
    assert.equal(await current.count(), 1, `${edition.file} highlights one current row on reopen`);
    const navVisible = await current.evaluate(link => {
      const nav = link.closest('nav').getBoundingClientRect();
      const row = link.getBoundingClientRect();
      return row.bottom >= nav.top && row.top <= nav.bottom;
    });
    assert.equal(navVisible, true, `${edition.file} scrolls the current row into the nav`);
    assert.ok(await register.locator('#back-section').getAttribute('href'), `${edition.file} has a previous section`);
    assert.ok(await register.locator('#next-section').getAttribute('href'), `${edition.file} has a next section`);

    const keep = register.locator('#keep');
    for (const viewport of [{width: 320, height: 568}, {width: 568, height: 320}]) {
      await page.setViewportSize(viewport);
      await closeRegister(page);
      await openRegister(page);
      assert.equal(await keep.isVisible(), true,
        `${edition.file} keeps bookmark control visible at ${viewport.width}x${viewport.height}`);
      await assertBookmarkUsable(page, keep, viewport, edition.file);
      await keep.click();
    }
  } finally {
    await page.close();
  }
}

test('chapter index binds four rendered editions', {timeout: 60_000}, async () => {
  const launch = process.env.BROWSER_PATH
    ? {executablePath: process.env.BROWSER_PATH}
    : {channel: 'chrome'};
  const browser = await chromium.launch(launch);
  try {
    for (const edition of editions) await exerciseEdition(browser, edition);
  } finally {
    await browser.close();
  }
});
