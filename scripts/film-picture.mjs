// Adapt one prepared edition to the project's checked sound, caption and chapter tools.
import assert from 'node:assert/strict'
import { createHash, randomUUID } from 'node:crypto'
import {
  closeSync, existsSync, lstatSync, mkdirSync, mkdtempSync, openSync, readFileSync, readSync,
  renameSync, rmSync, writeFileSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { render } from '@finisveld/web-film'
import { storyEdition } from '@finisveld/web-film/story'
import edition from '../web-film.config.mjs'
import { timingOf } from '../src/lib/chapter-record.mjs'
import { editionFrames } from '../src/lib/edition-audit.mjs'
import { picture } from '../src/lib/film-format.mjs'
import { localFile } from './chapter-files.mjs'
import { digest } from './studio-clock.mjs'

const root = resolve(import.meta.dirname, '..')
const prints = join(root, '.renders')
export const readers = resolve(root, process.env.SONNET_READERS || '.web-film/editions')
const quality = picture.height === 2160 ? 'master' : 'preview'
const stemFor = ({lang,cut}) => (cut === 'short' ? 'sonnet-short' : 'sonnet-reader') + (lang === 'en' ? '-en' : '')

function fileHash(file) {
  const fd = openSync(file, 'r')
  const buffer = Buffer.allocUnsafe(1024 * 1024)
  const hash = createHash('sha256')
  try {
    for (let n; (n = readSync(fd, buffer)) > 0;) hash.update(buffer.subarray(0,n))
    return hash.digest('hex')
  } finally { closeSync(fd) }
}

export function prepared(variant, folder = readers, profile = quality) {
  const stem = stemFor(storyEdition(variant))
  const page = localFile(folder, stem + '.html')
  const schedule = readFileSync(localFile(folder, stem + '.chapters.json'))
  const clock = JSON.parse(schedule)
  const verified = JSON.parse(readFileSync(localFile(folder, 'picture-sources.json')))
  if (verified.preview !== false && profile !== 'preview') throw Error('Production sources are required')
  const source = fileHash(page)
  if (verified.pages?.[stem] !== source || clock.studio?.source !== source)
    throw Error('Prepared picture sources changed. Run yarn film:prepare.')
  const shots = editionFrames(clock)
  assert.equal(shots.at(-1).end, clock.frames)
  const timing = timingOf({...clock, ...clock.studio})
  const key = digest(JSON.stringify([variant, profile, source, digest(schedule), verified.preview,
    process.env.SEEK2MP4_GPU_RASTER ?? '0', process.env.SONNET_ENCODER ?? 'auto',
    ...['web-film.config.mjs','scripts/web-film.browser.js','scripts/studio-clock.mjs','yarn.lock']
      .map(name => fileHash(localFile(root,name)))]))
  return {stem, timing, shots, key}
}

export function selectionFor(source, from, to) {
  const {shots} = source
  if (from === undefined && to === undefined) return {startFrame:0, endFrame:shots.at(-1).end}
  const first = shots.find(s => s.id === from)
  const last = shots.find(s => s.id === to)
  if (!first || !last || first.start > last.start) throw Error('Unknown or reversed chapter range')
  return {startFrame:first.start, endFrame:last.end}
}

export async function capture({variant, folder = readers, output, workers, from, to, signal, profile = quality}) {
  if (!/^(?:[1-9]|[12][0-9]|3[0-2])$/.test(String(workers))) throw Error('Select 1 to 32 picture workers')
  process.env.SEEK2MP4_GPU_RASTER ??= '0'
  const film = await edition({variant, quality:profile, readers:folder})
  const result = await render(film, {output, from, to, incremental:true, signal}, {
    dir:root, quality:profile, encoder:process.env.SONNET_ENCODER, workers:Number(workers),
  })
  assert.equal(result.outputFrames, (to ?? film.frameCount) - (from ?? 0))
  if (result.fallback) throw Error('Review the picture fallback before finishing. ' + result.fallback)
  const {output:_, manifest, ...evidence} = result
  console.log(variant, result.encodedFrames, 'encoded,', result.cachedFrames, 'cached,', result.repeatedFrames, 'repeated')
  return {...evidence, manifest:manifest?.id}
}

function reelName(key, checksum) {
  return '.renders/chapter-' + key + '/0000000-' + checksum.slice(0,32) + '.mp4'
}

// A previous preview, obsolete index or modified MP4 cannot become a master at the finish step.
export function verifyPicture(index, variant, from, to, source = prepared(variant), workspace = root) {
  const {webFilm, paths} = index
  if (webFilm?.key !== source.key || webFilm.variant !== variant || webFilm.quality !== quality || index.scale !== picture.scale ||
      !/^[a-f0-9]{64}$/.test(webFilm.checksum)) throw Error('Record the current Web Film picture before finishing')
  const span = selectionFor(source, from, to)
  assert.deepEqual([index.lang,index.from,index.to,index.fps], [storyEdition(variant).lang,from,to,30])
  assert.deepEqual(timingOf(index), source.timing)
  assert.deepEqual([index.startFrame,index.endFrame], [span.startFrame,span.endFrame])
  const {width,height,outputFrames} = webFilm.receipt
  assert.deepEqual([width,height,outputFrames],[picture.width,picture.height,span.endFrame-span.startFrame])
  const relative = reelName(source.key,webFilm.checksum)
  assert.deepEqual(paths,[relative])
  assert.equal(fileHash(localFile(workspace,relative)), webFilm.checksum, 'Web Film reel changed')
  return paths
}

function directory(folder) {
  if (!existsSync(folder)) mkdirSync(folder)
  const stat = lstatSync(folder)
  if (!stat.isDirectory() || stat.isSymbolicLink()) throw Error('Unsafe print folder')
}

export async function recordPicture({variant, from, to, workers, signal}) {
  const {lang,cut} = storyEdition(variant)
  if ((cut === 'short') !== (from === undefined && to === undefined)) throw Error('Expected a short or chapter range')
  const source = prepared(variant)
  const {startFrame,endFrame} = selectionFor(source,from,to)
  const name = cut === 'short' ? source.stem + '.reels.json' : 'cut-' + lang + '-' + from + '-' + to + '.json'
  directory(prints)
  const indexFile = join(prints,name)
  const previous = () => {
    if (!existsSync(indexFile)) return null
    const file = localFile(root,'.renders/'+name)
    const old = JSON.parse(readFileSync(file))
    if (!Array.isArray(old.paths) || old.fps !== 30 ||
        (cut === 'full' && (old.lang !== lang || old.from !== from || old.to !== to)))
      throw Error('Refusing to replace an unrelated index')
    return fileHash(file)
  }
  const original = previous()
  const work = mkdtempSync(join(prints,'.web-film-'))
  try {
    const output = join(work,'reel.mp4')
    const receipt = await capture({variant,output,workers,from:startFrame,to:endFrame,signal})
    const checksum = fileHash(output)
    const relative = reelName(source.key,checksum)
    const dest = join(root,relative)
    directory(join(prints,'chapter-'+source.key))
    if (existsSync(dest)) assert.equal(fileHash(localFile(root,relative)),checksum,'Existing reel is corrupt')
    else renameSync(output,dest)
    const index = {...source.timing,lang,from,to,fps:30,scale:picture.scale,startFrame,endFrame,paths:[relative],
      webFilm:{key:source.key,variant,checksum,quality,receipt}}
    const staged = join(work,randomUUID()+'.json')
    writeFileSync(staged,JSON.stringify(index,null,2)+'\n',{flag:'wx',flush:true})
    signal?.throwIfAborted()
    assert.equal(prepared(variant).key, source.key, 'Reader changed during recording')
    assert.equal(previous(),original,'Index changed during recording')
    renameSync(staged,indexFile)
    return index
  } finally { rmSync(work,{recursive:true,force:true,maxRetries:3}) }
}

export async function recordSeries(jobs) {
  const controller = new AbortController()
  const cancel = () => controller.abort()
  for (const name of ['SIGINT','SIGTERM']) process.once(name,cancel)
  try {
    for (const job of jobs) await recordPicture({...job,signal:controller.signal})
  } finally {
    for (const name of ['SIGINT','SIGTERM']) process.off(name,cancel)
  }
}
