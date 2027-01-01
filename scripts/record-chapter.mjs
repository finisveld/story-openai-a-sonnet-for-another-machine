// Keep the range CLI and the checked chapter index consumed by the existing finishing tools.
import { parseArgs } from '../src/lib/chapter-record.mjs'
import { recordSeries } from './film-picture.mjs'

const {lang,from,to,workers} = parseArgs(process.argv.slice(2))
await recordSeries([{variant:lang+'-full',from,to,workers}])
