// One short decoded comparison. No implicit whole-film or whole-chapter selection.
import assert from 'node:assert/strict'
import { parseArgs } from 'node:util'
import { render } from '@finisveld/web-film'
import { storyEdition } from '@finisveld/web-film/story'
import edition from '../web-film.config.mjs'

export function windowFor(film, shot, at = '0') {
  const scene = film.shots.find(s => s.id === shot)
  if (!scene) throw Error('Unknown shot')
  if (!/^(0|[1-9]\d*)$/.test(at) || Number(at) >= scene.end - scene.start)
    throw Error('Choose a zero-based frame inside the shot')
  const center = scene.start + Number(at)
  return {from:Math.max(0,center-15), to:Math.min(film.frameCount,center+15)}
}

if (import.meta.main) {
  const {positionals,values} = parseArgs({allowPositionals:true,options:{
    variant:{type:'string',default:'zh-short'},at:{type:'string'},encoder:{type:'string',default:'auto'}
  }})
  if (positionals.length !== 1) throw Error('Use yarn film:smoke <shot> [--variant zh-short] [--at 0]')
  const [shot] = positionals
  const {variant,at,encoder} = values
  storyEdition(variant)
  if (!['auto','nvenc','x264'].includes(encoder)) throw Error('Choose auto, nvenc or x264')
  process.env.SEEK2MP4_GPU_RASTER ??= '0'
  const quality = 'preview'
  const film = await edition({variant,quality})
  const range = windowFor(film,shot,at)
  const output = '.web-film/smoke/' + variant + '-' + shot + '-' + range.from + '.mp4'
  const result = await render(film,{...range,output,check:true,deferReview:true},{quality,encoder,workers:2})
  const {comparison,fallback,outputFrames,cachedFrames,elapsedMs} = result
  console.log(JSON.stringify({variant,shot,...range,output,outputFrames,cachedFrames,elapsedMs,comparison,fallback}))
  assert.equal(outputFrames,range.to-range.from)
  assert.ok(comparison?.exact && !fallback,'Check the decoded frames before continuing')
}
