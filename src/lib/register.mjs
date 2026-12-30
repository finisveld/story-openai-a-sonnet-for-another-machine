const register = $('#register');
const registerLines = all('#register nav a');
let device;
try { device = window.localStorage; } catch { /* No persistence in this context. */ }
const isShort=register.dataset.edition==='short';
if (!isShort) mountIndex(register);
const inEnglish=document.documentElement.lang==='en';
const localText=(zh,en)=>inEnglish?en:zh;
const place = createReadingMark(device, isShort?'finisveld.sonnet.short.place':'finisveld.sonnet.zh.place');
function pageIndex() {
  const entries = registerLines.filter(a=>screen.matches || !['#nightfall','#calendar','#publication-year'].includes(a.hash)).map(link=>{
    const id = link.hash.slice(1);
    const weight=['textbook','three-minutes','cafe-painting'].includes(id)?3:
      ['sonnet-reader','report-title','reply','nightfall','two-voices','calendar','publication-year'].includes(id) ? .5 : 1;
    return { id, weight, top: Math.max(0,document.getElementById(id).getBoundingClientRect().top+scrollY) };
  });
  entries.push({ id:'end', top:document.documentElement.scrollHeight });
  return entries.at(-1).top > innerHeight ? reachableStops(entries,innerHeight) : entries;
}
function currentMark(){
  const saved=place.read();
  if (!screen.matches && saved?.id==='nightfall') return {id:'lake-year',fraction:0};
  if (!screen.matches && ['calendar','publication-year'].includes(saved?.id)) return {id:'year-77',fraction:0};
  return saved;
}
function updatePlace(message){
  const sections = pageIndex();
  const index=createFolioIndex(sections);
  const here=index.locate(settleReadingPosition(Math.max(scrollY,0)+.5,[...passages.values()]));
  $('#read-share').textContent=localText('全篇约 ','About ')+Math.round(here.progress*100)+'%';
  for (const [selector,id] of [['#back-section',here.previous],['#next-section',here.next]]){
    const link=$(selector);
    if(id)link.href='#'+id;
    else link.removeAttribute('href');
  }
  const saved = currentMark();
  const available = resume(sections,saved) !== null;
  $('#return-to').hidden = !available;
  $('#forget').hidden = !saved;
  const label = registerLines.find(a=>a.hash.slice(1)===saved?.id)?.querySelector('span').textContent;
  $('#place-note').textContent=message || (available?localText('上次读到「'+label+'」','Last read · '+label):saved?localText('原来的篇目已调整。','This section has moved.'):localText('书签只保存在这个浏览器里。','Saved in this browser only.'));
  for (const link of registerLines) {
    if (link.hash.slice(1)===here?.id) link.setAttribute('aria-current','location');
    else link.removeAttribute('aria-current');
  }
}
$('#open-book').addEventListener('click',()=>{
  toolsPanel.close(true);
  document.documentElement.classList.toggle('has-gutter',innerWidth > document.documentElement.clientWidth);
  register.showModal();
  updatePlace();
  const list = $('#register nav');
  const current = list.querySelector('[aria-current]');
  if(current) list.scrollTop = current.getBoundingClientRect().top-list.getBoundingClientRect().top+list.scrollTop-list.clientHeight*.4;
});
register.addEventListener('click', e=>{
  const link=e.target.closest('a[href]');
  if (link) {
    register.close();
    if (link.hash && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
      const target=pageIndex().find(section=>section.id===link.hash.slice(1));
      if(target && target.top<document.getElementById(target.id).getBoundingClientRect().top+scrollY-1){
        requestAnimationFrame(()=>scrollTo({top:target.top,behavior:'instant'}));
      }
    }
  }
  if (e.target===register) {
    const b=register.getBoundingClientRect();
    if(e.clientX<b.left || e.clientX>b.right || e.clientY<b.top || e.clientY>b.bottom) register.close();
  }
});
$('#keep').addEventListener('click',()=>{
  const y=settleReadingPosition(Math.max(0,scrollY),[...passages.values()]);
  const index=pageIndex();
  const nearest=index.find(section=>Math.abs(section.top-y)<.75);
  const ok=place.save(bookmark(index,nearest?.top??y));
  updatePlace(ok?localText('已记下。下次打开目录，点「接着读」。','Saved. Choose Resume to return.'):localText('无法保存书签，请检查浏览器存储权限。','Could not save. Check browser storage.'));
});
$('#forget').addEventListener('click',()=>{
  updatePlace(place.clear()?localText('书签已移除。','Bookmark removed.'):localText('无法移除书签。','Could not remove bookmark.'));
});
$('#return-to').addEventListener('click',()=>{
  const saved=currentMark();
  const y=resume(pageIndex(),saved);
  if(y===null) return updatePlace(localText('书签已失效。','Bookmark unavailable.'));
  register.close();
  const target=document.getElementById(saved.id);
  target.tabIndex=-1;
  target.focus({preventScroll:true});
  scrollTo({top:y,behavior:'instant'});
});
