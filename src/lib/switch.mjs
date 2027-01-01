// Shared shots survive translation. Across cuts stay at the preceding common scene.
const language=$('#language');
const cutLink=$('#cut');
const shotIds=['sonnet-reader','reply','report-title','ident','textbook','proofs','envelope','paper-letter','postal-run','festival','two-letters','missing-thread','three-minutes','heard','nightfall','lake-year','five-stitches','year-77','calendar','publication-year','cafe-painting','remaining-voice','nine-minutes','fourteen','sources'];
function landmarks(sharedOnly=false){
  if(!isShort&&!sharedOnly)return pageIndex();
  const sections=[];
  for(const id of shotIds){
    const el=document.getElementById(id);
    if(!el?.getClientRects().length)continue;
    const top=el.getBoundingClientRect().top+scrollY;
    if(top===sections.at(-1)?.top)sections.pop();
    sections.push({id,top});
  }
  return [...sections,{id:'end',top:document.documentElement.scrollHeight}];
}
function translatedLink(event){
  const sections=landmarks();
  const y=settleReadingPosition(Math.max(0,scrollY),[...passages.values()]);
  const anchor=sections.find(s=>Math.abs(s.top-y)<.75);
  const here=bookmark(sections,anchor?.top??y);
  if(!here)return;
  const link=event.currentTarget;
  if(link!==language && link!==cutLink){
    const url=new URL(link.href);
    const [scene,progress]=encodePlace(here).split('~');
    // The envelope is a transition into the letter, without a separate script section.
    url.hash=scene==='#envelope'?'#paper-letter':scene;
    url.search='';
    if(progress && scene!=='#envelope')url.searchParams.set('progress',progress);
    link.href=url.href;
    return;
  }
  language.hash=encodePlace(here);
  const common=bookmark(landmarks(true),anchor?.top??y);
  cutLink.hash=common&&common.id!=='sonnet-reader'?'#'+common.id:'';
}
for(const link of [language,cutLink,$('#manuscript'),$('#read-manuscript')]){
  for(const action of ['focus','pointerdown','click','contextmenu'])link.addEventListener(action,translatedLink);
}
const mark=decodePlace(location.hash,[...new Set([...shotIds,...registerLines.map(a=>a.hash.slice(1))])]);
if(mark && (mark.fraction || !screen.matches)){
  document.fonts.ready.then(()=>requestAnimationFrame(()=>{
    const sections=landmarks();
    const fallback={nightfall:'lake-year',calendar:'year-77','publication-year':'year-77',envelope:'paper-letter'};
    const y=resume(sections,mark)??resume(sections,{id:fallback[mark.id],fraction:0});
    if(y!==null)scrollTo({top:y,behavior:'instant'});
  }));
}

// Tab-local recovery is separate from the reader's explicit bookmark. Never
// reinterpret a shared deep link as a reload, or restore during studio capture.
if(!recording){
  let storage;
  try{storage=window.sessionStorage}catch{}
  const slot=createReadingMark(storage,'finisveld.sonnet.progress.'+(inEnglish?'en':'zh')+(isShort?'.short':'.long'));
  const writer=createResumeWriter({write:m=>slot.save(m)});
  let measured,ready=false,dirty=false;
  function samplePlace(){
    measured??=pageIndex();
    writer.offer(bookmark(measured,Math.max(0,scrollY)));
    dirty=false;
  }
  const invalidatePlace=()=>{measured=null};
  new ResizeObserver(invalidatePlace).observe(document.body);
  screen.addEventListener('change',invalidatePlace);
  addEventListener('scroll',()=>{
    if(!ready||dirty)return;
    dirty=true;requestAnimationFrame(samplePlace);
  },{passive:true});
  addEventListener('pagehide',event=>{
    if(ready){samplePlace();writer.flush()}
    if(!event.persisted)writer.dispose();
  });
  document.fonts.ready.then(()=>requestAnimationFrame(()=>{
    const y=reloadPlace({navigationType:performance.getEntriesByType('navigation')[0]?.type,
      hash:location.hash,sections:pageIndex(),saved:slot.read()});
    if(y!==null&&scrollY===0&&!document.documentElement.classList.contains('directing'))scrollTo({top:y,behavior:'instant'});
    ready=true;
  }));
}
