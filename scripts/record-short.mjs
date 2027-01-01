// Stage complete Web Film pictures without changing a checked movie.
import { recordSeries } from './film-picture.mjs'

const [workers = '2', ...files] = process.argv.slice(2)
if (!files.length) files.push('sonnet-short','sonnet-short-en')
await recordSeries(files.map(file => {
  if (!['sonnet-short','sonnet-short-en'].includes(file)) throw Error('Unknown short edition')
  return {variant:file === 'sonnet-short' ? 'zh-short' : 'en-short',workers}
}))
