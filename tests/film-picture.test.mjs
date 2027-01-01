import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { windowFor } from '../scripts/film-smoke.mjs'
import { prepared, verifyPicture } from '../scripts/film-picture.mjs'
import { digest } from '../scripts/studio-clock.mjs'
import { picture } from '../src/lib/film-format.mjs'

test('smoke tests cover a transition or an exact pose with at most thirty frames', () => {
  const film = {frameCount:60000,shots:[{id:'start',start:0,end:75},{id:'long',start:75,end:60000}]}
  assert.deepEqual(windowFor(film,'start'), {from:0,to:15})
  assert.deepEqual(windowFor(film,'long'), {from:60,to:90})
  assert.deepEqual(windowFor(film,'long','120'), {from:180,to:210})
  assert.deepEqual(windowFor(film,'long','59924'), {from:59984,to:60000})
  for (const at of ['-1','1.5','59925','']) assert.throws(()=>windowFor(film,'long',at))
  assert.throws(()=>windowFor(film,'missing'))
})

test('a chapter index binds its source, clock, profile, frame range and exact reel', t => {
  const folder = mkdtempSync(join(tmpdir(),'sonnet-index-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const write = (name,value) => writeFileSync(join(folder,name),JSON.stringify(value))
  const html = '<head></head><body>edition</body>'
  const page = join(folder,'sonnet-reader.html')
  writeFileSync(page,html)
  const studio = {source:digest(html),holds:[],epoch:0,events:[],titles:{intro:'Title',move:'Move'}}
  const clock = {marks:[{id:'intro',ms:0},{id:'move',ms:4000}],frames:150,durationMs:5000,studio}
  write('sonnet-reader.chapters.json',clock)
  const sources = {preview:false,pages:{'sonnet-reader':digest(html)}}
  write('picture-sources.json',sources)
  const variant = 'zh-full'
  const quality = picture.height === 2160 ? 'master' : 'preview'
  const source = prepared(variant,folder)
  const checksum = digest('reel')
  const dir = '.renders/chapter-' + source.key
  mkdirSync(join(folder,dir),{recursive:true})
  const path = dir + '/0000000-' + checksum.slice(0,32) + '.mp4'
  writeFileSync(join(folder,path),'reel')
  const index = {...source.timing,lang:'zh',fps:30,scale:picture.scale,from:'move',to:'move',
    startFrame:120,endFrame:150,paths:[path],webFilm:{key:source.key,variant,quality,checksum,
      receipt:{width:picture.width,height:picture.height,outputFrames:30}}}
  const verify = (changes={}) => verifyPicture({...index,...changes},variant,'move','move',prepared(variant,folder),folder)
  assert.deepEqual(verify(),[path])
  for (const change of [{startFrame:119},{scale:0},{webFilm:undefined},{paths:['other.mp4']},
    {webFilm:{...index.webFilm,quality:'stale'}},{webFilm:{...index.webFilm,receipt:{}}}])
    assert.throws(()=>verify(change))
  writeFileSync(join(folder,path),'changed')
  assert.throws(()=>verify(),/reel changed/)
  write('sonnet-reader.chapters.json',{...clock,studio:{...studio,epoch:50}})
  assert.throws(()=>verify(),/current Web Film/)
  write('picture-sources.json',{...sources,preview:true})
  assert.throws(()=>prepared(variant,folder,'master'),/Production sources/)
  assert.ok(prepared(variant,folder,'preview'))
  writeFileSync(page,html+' ')
  assert.throws(()=>prepared(variant,folder,'preview'),/sources changed/)
})
