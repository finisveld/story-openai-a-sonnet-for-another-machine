import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'

const output = new URL('../.renders/covers/', import.meta.url)
await mkdir(output, {recursive: true})
const executablePath = process.env.BROWSER_PATH
const browser = await chromium.launch(executablePath ? {executablePath} : {channel: 'chrome'})
try {
  const page = await browser.newPage({offline: true})
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  for (const lang of ['zh', 'en']) {
    const url = new URL('./index.html?lang=' + lang, import.meta.url)
    await page.goto(url.href)
    await page.evaluate(() => document.fonts.ready)
    const title = page.locator('svg g:visible')
    assert.equal(await title.getAttribute('class'), lang)
    assert.equal((await title.textContent()).replace(/\s/g, ''), (await page.title()).replace(/\s/g, ''))
    if (lang === 'zh') {
      assert.ok(await page.evaluate(() => [...document.fonts].some(
        font => font.family === 'StorySong' && font.status === 'loaded')), 'Missing reader font')
    }
    for (const width of [3840, 1920]) {
      const height = width * 9 / 16
      await page.setViewportSize({width, height})
      assert.deepEqual(await page.locator('main').boundingBox(), {x: 0, y: 0, width, height})
      for (const text of await page.locator('svg text:visible').all()) {
        const box = await text.boundingBox()
        assert.ok(box.x > 0 && box.x + box.width < width / 2 && box.y > 0 && box.y + box.height < height,
          'Text outside the left panel')
      }
      assert.deepEqual(errors, [])
      const master = width === 3840
      const path = fileURLToPath(new URL(`sonnet-${lang}.${master ? 'png' : 'jpg'}`, output))
      await page.screenshot({path, quality: master ? undefined : 94})
      console.log(path)
    }
  }
} finally {
  await browser.close()
}
