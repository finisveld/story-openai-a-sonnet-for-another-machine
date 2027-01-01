// This adapter is loaded only by the private film stage.
window.webFilmAdapter = async (page, {fps,density,data}) => {
  const doc = page.document
  if (page.devicePixelRatio !== 1 || page.sonnetRasterScale !== density ||
      doc.documentElement.lang.split('-')[0] !== data.lang) throw Error('Unexpected Sonnet layout or language')
  await Promise.all(Array.from(doc.images,img => {img.loading='eager'; return img.decode()}))
  await page.sonnetDirectorFrame(0)
  const {durationMs,holds} = page.sonnetTiming()
  const same = (a,b) => JSON.stringify(a) === JSON.stringify(b)
  if (durationMs !== data.duration || !same(page.sonnetChapters(),data.marks) || !same(holds,data.declared))
    throw Error('The capture clock differs from the studio clock. Check chapter positions and holds.')
  return {
    async seekFrame(frame, {jump}) {
      const ms = frame*1000/fps
      if (jump) await page.sonnetDirectorFrame(ms)
      await page.sonnetDirectorFrame(ms,true)
    }
  }
}
