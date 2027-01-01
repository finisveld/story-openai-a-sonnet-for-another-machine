import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {fileURLToPath} from 'node:url'
import {chromium} from 'playwright-core'

const studies = process.argv.includes('--studies')
const designs = studies ? ['post','book','dusk'] : ['post']
const output = new URL(studies ? '../.renders/covers/studies/' : '../.renders/covers/', import.meta.url)
await mkdir(output, {recursive: true})
const executablePath = process.env.BROWSER_PATH
const browser = await chromium.launch(executablePath ? {executablePath} : {channel: 'chrome'})
try {
  const page = await browser.newPage({offline: true})
  const errors = []
  page.on('pageerror', error => errors.push(error.message))
  const previews = []
  for (const art of designs) {
    for (const lang of ['zh', 'en']) {
      const stem = studies ? `sonnet-${art}-${lang}` : `sonnet-${lang}`
      previews.push(stem + '.jpg')
      const url = new URL(`./index.html?lang=${lang}`, import.meta.url)
      if (studies) url.searchParams.set('art', art)
      await page.goto(url.href)
      assert.equal(await page.locator('html').getAttribute('data-art'), art)
      await page.evaluate(async () => {
        if (!window.coverReady) throw new Error('Cover script did not load')
        await window.coverReady
      })
      await page.evaluate(() => document.fonts.ready)
      const title = page.locator('svg g:visible')
      assert.ok(await title.evaluate((group, lang) => group.classList.contains(lang), lang))
      assert.equal((await title.textContent()).replace(/\s/g, ''), (await page.title()).replace(/\s/g, ''))
      if (lang === 'zh') {
        assert.ok(await page.evaluate(() => [...document.fonts].some(
          font => font.family === 'StorySong' && font.status === 'loaded')), 'Missing reader font')
      }
      for (const width of [3840, 1920]) {
        const height = width * 9 / 16
        await page.setViewportSize({width, height})
        assert.deepEqual(await page.locator('main').boundingBox(), {x: 0, y: 0, width, height})
        const right = art === 'book' ? width : width / 2
        for (const text of await page.locator('svg text:visible').all()) {
          const box = await text.boundingBox()
          assert.ok(box.x > 0 && box.x + box.width < right && box.y > 0 && box.y + box.height < height,
            'Text outside the title area')
        }
        assert.deepEqual(errors, [])
        const master = width === 3840
        const path = fileURLToPath(new URL(`${stem}.${master ? 'png' : 'jpg'}`, output))
        await page.screenshot({path, quality: master ? undefined : 94})
        console.log(path)
      }
    }
  }
  if (studies) {
    await page.setViewportSize({width: 1980, height: 1700})
    await page.setContent(`<style>
      body {margin: 20px; background: #18181a; display: grid; grid-template-columns: 1fr 1fr; gap: 20px}
      img {width: 960px; height: 540px}
    </style>${previews.map(name => `<img src="${new URL(name,output).href}">`).join('')}`)
    await page.evaluate(() => Promise.all([...document.images].map(image => image.decode())))
    const path = fileURLToPath(new URL('comparison.jpg', output))
    await page.screenshot({path, quality: 95})
    console.log(path)
  }
} finally {
  await browser.close()
}
