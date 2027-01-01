// Isolate the high-density studio page from ordinary reading and from reviewed masters.
import {createHash, randomUUID} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs'
import {fileURLToPath, pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {chromium} from 'playwright-core'
import {editionFrames} from './src/lib/edition-audit.mjs'
import {filmFormat, layout} from './src/lib/film-format.mjs'
import {planFrames} from './src/lib/press-cues.mjs'

const root = fileURLToPath(new URL('.',import.meta.url))
const json = file => JSON.parse(readFileSync(file,'utf8'))
function save(file, bytes) {
  const tmp = file + '.' + randomUUID()
  try {
    writeFileSync(tmp,bytes,{flag:'wx'})
    renameSync(tmp,file)
  } finally { rmSync(tmp,{force:true}) }
}

async function measure(entry, clock) {
  const executablePath = process.env.BROWSER_PATH
  const browser = await chromium.launch(executablePath ? {executablePath} : {channel:'chrome'})
  try {
    const page = await browser.newPage({viewport:layout,offline:true,deviceScaleFactor:1})
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    await page.goto(pathToFileURL(entry).href + '?studio')
    const timing = await page.evaluate(async () => {
      await document.fonts.ready
      await Promise.all(Array.from(document.images,img => {img.loading='eager'; return img.decode()}))
      await window.sonnetDirectorFrame(0)
      const {durationMs,holds} = window.sonnetTiming()
      return {durationMs,holds,marks:window.sonnetChapters()}
    })
    if (errors.length || timing.durationMs !== clock.durationMs ||
        JSON.stringify(timing.marks) !== JSON.stringify(clock.marks))
      throw Error('Reader and chapter clocks differ. Rebuild the portable pages and chapter sheets.')
    return timing.holds
  } finally { await browser.close() }
}

export default async function film({variant = 'zh-full', quality = 'master'} = {}) {
  if (!/^(zh|en)-(short|full)$/.test(variant)) throw Error('Use zh-full, en-full, zh-short or en-short')
  const [lang,cut] = variant.split('-')
  const name = 'sonnet-' + (cut === 'full' ? 'reader' : 'short') + (lang === 'en' ? '-en' : '')
  const folder = resolve(root,process.env.SONNET_READERS || '.renders')
  const input = resolve(folder,name+'.html')
  const chapterFile = resolve(folder,name+'.chapters.json')
  const clock = json(chapterFile)
  const fps = 30
  const shots = editionFrames(clock,fps)
  const frameCount = shots.at(-1).end
  if (clock.frames !== frameCount) throw Error('Incorrect chapter frame count')
  const {width,height,scale} = filmFormat(quality === 'preview' ? '1' : '0')
  const source = readFileSync(input,'utf8')
  if (!source.includes('<head>')) throw Error('Expected a portable reader')
  // Preserve the two measured caption heights when Chromium rounds fractional borders.
  const rules = '.recording #heard .thread-stage.tied figcaption{line-height:27px}' +
    '.recording #two-desks .relay-seals figcaption{line-height:20px}'
  const html = source.replace('<head>',`<head><script>window.sonnetRasterScale=${scale}</script><style>${rules}</style>`)
  const digest = createHash('sha256').update(html).update(JSON.stringify(clock)).digest('hex')
  const staging = resolve(root,'.web-film','readers')
  mkdirSync(staging,{recursive:true})
  const entry = resolve(staging,digest+'.html')
  if (!existsSync(entry) || readFileSync(entry,'utf8') !== html) save(entry,html)
  const sheet = entry+'.holds.json'
  if (!existsSync(sheet)) save(sheet, JSON.stringify(await measure(entry,clock)))
  const declared = json(sheet)
  const holds = planFrames(clock.durationMs,fps,declared,frameCount).flatMap(chunk =>
    chunk.runs.filter(r => r.repeat > 1).map(r => ({start:r.frame,end:r.frame+r.repeat})))
  return {
    name:'sonnet', entry, query:'studio', adapter:'scripts/web-film.browser.js',
    inputs:[input,chapterFile,sheet], width,height, viewport:{...layout,scale:'transform'},
    fps,frameCount,shots,holds,data:{lang,marks:clock.marks,duration:clock.durationMs,declared}
  }
}
