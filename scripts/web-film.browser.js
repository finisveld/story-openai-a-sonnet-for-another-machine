// This adapter is loaded only by the private film stage.
window.webFilmAdapter = async (page, {fps,density,data}) => {
  const doc = page.document
  if (page.devicePixelRatio !== 1 || page.sonnetRasterScale !== density ||
      doc.documentElement.lang.split('-')[0] !== data.lang) throw Error('Unexpected Sonnet layout or language')
  await Promise.all(Array.from(doc.images,img => {img.loading='eager'; return img.decode()}))
  await page.sonnetDirectorFrame(0)
  const {durationMs,holds} = page.sonnetTiming()
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
  for (const [label,actual,expected] of [['chapter',page.sonnetChapters(),data.marks],['hold',holds,data.declared]]) {
    if (same(actual,expected)) continue
    const index = actual.findIndex((item,i)=>!same(item,expected[i]))
    throw Error('Studio '+label+' mismatch at '+index+' ('+JSON.stringify(actual[index])+' vs '+JSON.stringify(expected[index])+')')
  }
  if (durationMs !== data.duration) throw Error('Studio duration mismatch ('+durationMs+' vs '+data.duration+')')
  return {
    async seekFrame(frame, {jump}) {
      const ms = frame*1000/fps
      if (jump) await page.sonnetDirectorFrame(ms)
      await page.sonnetDirectorFrame(ms,true)
    }
  }
}
