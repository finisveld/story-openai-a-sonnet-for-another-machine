// Isolate the high-density studio page from ordinary reading and from reviewed masters.
import {defineStory,readerRegions,storyEdition} from '@finisveld/web-film/story'
import {randomUUID} from 'node:crypto'
import {existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
import {resolve} from 'node:path'
import {chromium} from 'playwright-core'
import {editionFrames} from './src/lib/edition-audit.mjs'
import {filmFormat, layout} from './src/lib/film-format.mjs'
import {holdFrames} from './src/lib/press-cues.mjs'
import {captionStyle, measuredStyle, digest, recordingCanvas, studioClock} from './scripts/studio-clock.mjs'

const root = fileURLToPath(new URL('.',import.meta.url))
const json = file => JSON.parse(readFileSync(file,'utf8'))
function save(file, bytes) {
  const tmp = file + '.' + randomUUID()
  try {
    writeFileSync(tmp,bytes,{flag:'wx'})
    renameSync(tmp,file)
  } finally { rmSync(tmp,{force:true}) }
}

// Older chapter sheets predate studio measurements. Measure one time at DPR 1
// for both preview and master, without changing the original production files.
async function legacyStudio(input, clock, staging, source) {
  const sheet = resolve(staging,digest(source+JSON.stringify(clock))+'.studio.json')
  if (existsSync(sheet)) return json(sheet)
  const executablePath = process.env.BROWSER_PATH
  const browser = await chromium.launch(executablePath ? {executablePath} : {channel:'chrome'})
  try {
    const page = await browser.newPage({viewport:layout,offline:true,deviceScaleFactor:1})
    const timing = await studioClock(page,input)
    if (timing.studio.source !== source || timing.durationMs !== clock.durationMs ||
        JSON.stringify(timing.marks) !== JSON.stringify(clock.marks))
      throw Error('Reader and chapter clocks differ. Rebuild the portable pages and chapter sheets.')
    save(sheet,JSON.stringify(timing.studio))
    return timing.studio
  } finally { await browser.close() }
}

export default async function film({variant = 'zh-full', quality = 'master'} = {}) {
  const {lang,cut} = storyEdition(variant)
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
  const staging = resolve(root,'.web-film','readers')
  mkdirSync(staging,{recursive:true})
  const hash = digest(source)
  const studio = clock.studio ?? await legacyStudio(input,clock,staging,hash)
  if (studio.source !== hash) throw Error('The reader has changed. Rebuild the chapter sheet with --studio.')
  const rules = captionStyle(studio.heights)+measuredStyle(studio.boxes,studio.verseFont)
  const html = recordingCanvas(source).replace('<head>',`<head><script>window.sonnetRasterScale=${scale}</script><style>${rules}</style>`)
  const entry = resolve(staging,digest(html)+'.html')
  if (!existsSync(entry) || readFileSync(entry,'utf8') !== html) save(entry,html)
  const declared = studio.holds
  const holds = holdFrames(clock.durationMs,fps,declared)
  const sources = resolve(folder,'picture-sources.json')
  const verified = existsSync(sources) ? json(sources) : null
  const previewOnly = verified?.preview !== false || verified.pages?.[name] !== hash
  const regions = []
  for (const id of ['ident','textbook','lake-year']) {
    if (!shots.some(shot=>shot.id===id)) continue
    const start = html.indexOf('id="'+id+'"')
    const stop = html.indexOf('</section>',start)
    if (start<0 || stop<=start) throw Error('Missing chapter boundary for '+id)
    regions.push(...readerRegions(html,id,start,stop))
  }
  return defineStory({
    variant,namespace:'finisveld/sonnet',previewOnly,name:'sonnet', entry, query:'studio', adapter:'scripts/web-film.browser.js',
    inputs:regions.length?[]:[input,chapterFile], width,height, viewport:{...layout,scale:'transform'},
    fps,frameCount,shots,holds,data:{lang,marks:clock.marks,duration:clock.durationMs,declared}
  },regions.length?{root,regions,layout:{heights:studio.heights,boxes:studio.boxes,marks:clock.marks}}:undefined)
}
