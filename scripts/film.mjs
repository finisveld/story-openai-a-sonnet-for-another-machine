// Preserve the two original score-only shorts. A named edition selects its narration and subtitle checks.
import { execFileSync } from 'node:child_process'
import { resolve } from 'node:path'
import { produce, selection } from './narrate.mjs'
import { recordSeries } from './film-picture.mjs'

process.chdir(resolve(import.meta.dirname,'..'))
const args = process.argv.slice(2)
if (args.length) produce(selection(args))
else {
  await recordSeries(['zh-short','en-short'].map(variant => ({variant,workers:2})))
  for (const task of ['scripts/finish-short.mjs','tests/films.mjs'])
    execFileSync(process.execPath,[task],{stdio:'inherit',windowsHide:true})
}
