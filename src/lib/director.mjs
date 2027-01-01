// One measured route per run. Capture and screen playback share the same stops.
const directorButton=$('#director');
const readerRoot=document.documentElement;
let playFrame=0, directorTime=0, directorRoute, lastTop, activeDirector=false;
function measureCut(){
  const limit=readerRoot.scrollHeight-innerHeight;
  const candidates=[];
  const {centers,sight}=eventGeometry();
  const positions=centers.map(y=>Math.round(y-sight));
  const track=createDispatchTrack(positions,times);
  const pixel=y=>Math.min(limit,Math.max(0,Math.round(y)));
  const readingMs=distance=>Math.max(850,distance/innerHeight*3800);
  const staticHold=(text,readMs=dwellMs)=>Math.max(650,readMs(text,document.documentElement.lang)-1450);
  // Keep source nodes local to measurement, keyed by the exact candidate that survives.
  const paragraphs=new WeakMap();
  function stop(y,holdMs=0,action=''){
    const point={y:pixel(y),holdMs,action};
    candidates.push(point);
    return point;
  }
  const top=el=>el.getBoundingClientRect().top+scrollY;
  const roots=all('.class-trip'),trips=[];
  for(const root of roots){
    if(!root.getClientRects().length)continue;
    const stage=root.querySelector(':scope > .class-stage');
    if(!stage)continue;
    // Match follow's travel, including when 100svh differs from innerHeight.
    const {top:offset,height}=root.getBoundingClientRect();
    const y=offset+scrollY;
    const sticky=stage.getBoundingClientRect().height;
    const start=pixel(y),end=pixel(y+height-sticky);
    if(!screen.matches||sticky<=0||end<=start){stop(start,4500);continue}
    const raw=root.dataset.travel,ms=Number(raw);
    const travelMs=/^\d+$/.test(raw)&&Number.isSafeInteger(ms)&&ms>0?ms:readingMs(end-start);
    trips.push({start,end,travelMs});
  }
  const performedShots=stagedRanges();
  const timed={'sonnet-reader':2100,reply:2500,'report-title':2000,'paper-letter':5400,'counterpoint':1600,'lake-year':1500,'wedding-rings':5667,'publication-year':2100};
  stop(0,2100,'sonnet-reader');
  for(const {id,top:y} of pageIndex()){
    if(roots.length&&document.getElementById(id)?.closest('.class-trip'))continue;
    if(id!=='end'&&id!=='three-minutes')stop(y,timed[id]??650,id);
  }
  const features='.time-quote,.relay-seals,.translation-time,.double-line,.parallel-proof,.first-pass,.case-art,.drawer-path,.journal li,.postal-stage,.thread-trip,.tied,.duet-trip,.proof-messages,.flower-post,.homecoming blockquote,.late-hours li,.loom,.moon-trip,.original,.spread,.score,.diagram-trip,.letters-art,.dictionary-art,.botanical,#trial-strips,.sample-leaf,.lake-reel,.vow-pair,#art-credits li,#envelope';
  for(const el of all('.copy > p,'+features)){
    if(!el.getClientRects().length||el.closest('.lake-stage,.class-trip,.has-focus,.diagram-trip.registered,.late-hours.projected,.return-horizon,.evidence-set.in-lens'))continue;
    const height=el.getBoundingClientRect().height;
    const text=(el.innerText??el.textContent).trim();
    const y=top(el)-Math.min(innerHeight*.22,Math.max(0,(innerHeight-height)/2));
    const kind=el.classList;
    if(el.id==='envelope'&&screen.matches){
      // Time the sender's initial separately from the decorative seal.
      const letter=el.querySelector('.mail').innerText.trim();
      stop(top(el),staticHold('H.\n'+letter),'sealed-letter');
    }else if(kind.contains('drawer-path')||kind.contains('first-pass')){
      if(screen.matches){
        const name=kind.contains('first-pass')?'names':'type';
        stop(top(el),1300,name);
        stop(top(el)+height-innerHeight,3300,name+'-end');
      }else stop(y,4500);
    }else if(kind.contains('case-art'))stop(y,11300,'pairs');
    else if(kind.contains('duet-trip')){
      stop(top(el),1600,'duet-start');
      stop(top(el)+height-innerHeight,3100,'duet-end');
    }else if(kind.contains('moon-trip')){
      stop(y,1800,'moon-start');
      stop(y+height-innerHeight,2700,'moon-end');
    }else if(el.matches('.late-hours li')){
      stop(top(el)+height*.5-innerHeight*(innerWidth<=720 ? .56 : .5),staticHold(text),'dispatch');
    }else if(kind.contains('lake-reel')){
      const stage=el.querySelector('.lake-stage');
      const travel=Math.max(0,height-stage.getBoundingClientRect().height);
      for(const pos of albumStops(stage.querySelectorAll('figure').length,top(el),travel))stop(pos,2100,'album');
    }else if(el.matches('.journal li')){
      const j=journal.indexOf(el);
      stop(positions[j],j===positions.length-1?3500:0,'journal');
    }else if(kind.contains('botanical'))stop(y,13650,'flowers');
    else if(kind.contains('score'))stop(y,4400,'score');
    else if(kind.contains('bilingual-study'))stop(y,7600,'grid');
    else if(kind.contains('original'))stop(y,3200);
    else if((!isShort||el.closest('#proofs'))&&el.matches('.copy.flow-copy > p:not(.rubric):not(.fine)')&&!el.matches(features)){
      // Merge by uncapped reading time; only surviving adjacent pairs get flowPace below.
      const point=stop(y,staticHold(text,finalReadMs));
      paragraphs.set(point,{el,text});
    }else stop(y,staticHold(text));
  }
  stop(limit,isShort&&recording?11000:3000,'finish');
  const marks=[],gap=Math.max(16,innerHeight*.085);
  for(const point of candidates.sort((a,b)=>a.y-b.y)){
    if(point.action!=='journal'&&point.y>=positions[0]&&point.y<=positions.at(-1))continue;
    // Reserve the whole shot before merging nearby prose and chapter marks.
    const margin=point.action==='journal'||point.y===0||point.y===limit?0:gap;
    if(performedShots.some(shots=>point.y>=shots[0].y-margin&&point.y<=shots.at(-1).y+margin))continue;
    if(trips.some(({start,end})=>point.y>=start-margin&&point.y<=end+margin))continue;
    const prev=marks.at(-1);
    if(prev&&point.y-prev.y<gap){
      if(point.action==='journal'||prev.action!=='journal'&&(point.y===limit||point.holdMs>prev.holdMs&&prev.y!==0))marks[marks.length-1]=point;
    }else marks.push(point);
  }
  // Never merge or offset these endpoints, even for a very short sticky range.
  for(const {start,end,travelMs} of trips){
    marks.push({y:start,holdMs:900,action:'class-start',travelMs},
      {y:end,holdMs:2000,action:'class-end'});
  }
  for(const shots of performedShots)marks.push(...shots);
  if(trips.length||performedShots.length)marks.sort((a,b)=>a.y-b.y);
  function consecutive(a,b){
    if(a.nextElementSibling!==b)return false;
    // A bare text caption also breaks the run, but indentation does not.
    for(let n=a.nextSibling;n&&n!==b;n=n.nextSibling){
      if(n.nodeType===3&&n.textContent.trim())return false;
    }
    return true;
  }
  const stops=timeLetter(marks.map((mark,i)=>{
    if(mark.travelMs!==undefined)return mark;
    const distance=marks[i+1]?.y-mark.y;
    if(mark.action==='camera'||mark.action==='pull')return {...mark,travelMs:1320};
    const opening=screen.matches&&['sonnet-reader','reply'].includes(mark.action);
    const travelMs=i===marks.length-1?0:opening?1620:readingMs(distance);
    const j=positions.indexOf(mark.y);
    if(j>=0&&j<times.length-1)return {...mark,travelMs:(times[j+1]-times[j])*1000};
    if(mark.action==='type')return {...mark,travelMs:24500};
    if(mark.action==='names')return {...mark,travelMs:12500};
    if(mark.action==='duet-start')return {...mark,travelMs:9000};
    if(mark.action==='class-end'&&distance<=innerHeight*1.16&&['class-start','line','camera'].includes(marks[i+1]?.action))return {...mark,travelMs:1460};
    // Both the final route and the source must agree on the next paragraph.
    const from=paragraphs.get(mark),to=paragraphs.get(marks[i+1]);
    if(from&&to&&consecutive(from.el,to.el)){
      const pace=flowPace(from.text,document.documentElement.lang,distance,innerHeight);
      return {...mark,holdMs:pace.holdMs,travelMs:pace.travelMs,flow:true};
    }
    return {...mark,travelMs};
  }));
  const cut=createReadingCut(stops);
  const epoch=cut.timeAt(positions[0]);
  // A cut can start just after the flower diagram while the controls are
  // still visible. Resolve it from shot time even outside its central hold.
  const flowers=stops.find(mark=>mark.action==='flowers');
  const petals=flowers && {start:cut.timeAt(flowers.y),duration:flowers.holdMs};
  return {stops,epoch,positions,petals,durationMs:cut.durationMs,
    at(ms){
      const pose=cut.at(ms);
      if(ms>=epoch&&ms<=epoch+times.at(-1)*1000){
        pose.elapsed=Math.round(ms-epoch)/1000;
        pose.y=track.positionAt(pose.elapsed);
      }
      return pose;
    },
    resumeAt(y,prev){
      if(y>=positions[0]&&y<=positions.at(-1))return this.timeAt(y);
      return cut.resumeAt(y,prev);
    },
    timeAt(y){
      return y>=positions[0]&&y<=positions.at(-1)?epoch+track.secondsAt(y)*1000:cut.timeAt(y);
    }
  };
}
// An explicitly chosen detail belongs to the reader for the rest of
// this shot. A clean playback and an offline seek perform the entire tour.
let chosenDetail;
const detailRoots={pairs:'.case-art','wedding-rings':'#wedding-rings',grid:'.bilingual-study',score:'.score',flowers:'.botanical'};
function rememberDetail(event){
  if(recording||activeDirector)return;
  for(const [action,selector] of Object.entries(detailRoots)){
    const node=event.target?.closest?.(selector);
    if(node){chosenDetail={action,node};return}
  }
}
for(const type of ['click','input','keydown'])window.addEventListener(type,rememberDetail,true);
function visibleDetail(){
  if(!chosenDetail)return;
  const r=chosenDetail.node.getBoundingClientRect();
  if(r.bottom<=0||r.top>=innerHeight||!r.height)chosenDetail=undefined;
  return chosenDetail?.action;
}
function directAt(route,ms){
  const pose=route.at(ms);
  const stop=route.stops[pose.index];
  identClock=stop.action==='ident'&&screen.matches?ms-route.timeAt(stop.y):null;
  scrollTo({top:pose.y,behavior:'instant'});
  lastTop=scrollY;
  performClock(route,ms,stop);
  if(identClock!==null){
    scheduleIdentSound(identClock);
    onScroll();
  }
  if(pose.elapsed!==undefined||stop.action==='journal'){
    const elapsed=pose.elapsed??times.at(-1);
    if(innerWidth<=720){
      const i=times.findLastIndex(t=>t<=elapsed);
      journal[i].style.setProperty('--hold-message',Math.max(0,scrollY-route.positions[i])*.8+'px');
    }
    expectedScroll=scrollY;
    showTime({elapsed,index:times.findLastIndex(t=>t<=elapsed),playing:false});
  }
  const preserved=recording?undefined:visibleDetail();
  if(route.petals&&preserved!=='flowers'){
    const {start,duration}=route.petals;
    const u=unit((ms-start)/duration);
    const overlay=u>.09, index=Math.min(14,Math.floor(u*15));
    if(recording||ms>=start&&ms<=start+duration){
      if(artLayer.getAttribute('aria-pressed')!==String(overlay))showDiagram(overlay);
      if(trace.valueAsNumber!==index+1)readPoint(index);
    }
  }
  if(!pose.holding||!stop.holdMs||stop.action===preserved)return;
  const t=unit((ms-route.timeAt(stop.y))/stop.holdMs);
  if(stop.action==='pairs')lightPairs(unit(t));
  if(stop.action==='wedding-rings')readRoll(t);
  if(stop.action==='grid')traceGrid(t);
  if(stop.action==='score'){
    const target=t>.42?'2':'1';
    const button=$('[data-slots="'+target+'"]');
    if(button.getAttribute('aria-pressed')!=='true')button.click();
  }
}
function indicateDirector(on){
  readerCamera?.holdOff();
  activeDirector=on;
  if(!on){
    clockCue=null;
    identClock=null;
    scheduleIdentSound(null);
  }
  readerRoot.classList.toggle('directing',on);
  directorButton.setAttribute('aria-pressed',String(on));
  directorButton.dataset.tip=on?localText('暂停导演模式','Pause director mode'):localText('导演模式 · 从这里播放','Director mode · Play from here');
  directorButton.setAttribute('aria-label',directorButton.dataset.tip);
}
function stopDirector(){
  if(!activeDirector)return;
  cancelAnimationFrame(playFrame);
  indicateDirector(false);
}
function startDirector(){
  pauseEvents();
  if(!isShort)pausePetals();
  const presented=readerCamera?.position()??scrollY;
  if(Math.abs(scrollY-presented)>.5)scrollTo({top:presented,behavior:'instant'});
  const inspecting=visibleDetail()||all('.class-trip[data-inspected-at]').some(el=>{
    const rect=el.getBoundingClientRect();
    return rect.top<innerHeight && rect.bottom>0 && Math.abs(Number(el.dataset.inspectedAt)-scrollY)<1;
  });
  const route=measureCut();
  const atEnd=scrollY>=readerRoot.scrollHeight-innerHeight-1;
  const resumeHere=directorRoute?.durationMs===route.durationMs;
  const fromClock=expectedScroll===scrollY&&showing&&Math.abs(route.at(route.epoch+showing.elapsed*1000).y-scrollY)<=1;
  directorTime=atEnd?0:fromClock?route.epoch+showing.elapsed*1000:resumeHere?route.resumeAt(scrollY,directorTime):route.timeAt(scrollY);
  directorRoute=route;
  indicateDirector(true);
  refresh();
  // A frame timestamp can predate measureCut, even when the callback runs
  // afterwards. Start on the reader's pixel and count actual time on screen.
  let before,firstFrame;
  function tick(){
    if(!activeDirector)return;
    const now=performance.now();
    firstFrame??=now;
    if(inspecting && now-firstFrame<1500){
      playFrame=requestAnimationFrame(tick);
      return;
    }
    if(before!==undefined)directorTime+=now-before;
    before=now;
    directAt(route,directorTime);
    if(directorTime>=route.durationMs){stopDirector();return}
    playFrame=requestAnimationFrame(tick);
  }
  playFrame=requestAnimationFrame(tick);
}
directorButton.addEventListener('click',()=>{
  toolsPanel.close(true);
  if(activeDirector)stopDirector();else startDirector();
});
for(const action of ['wheel','touchstart','pointerdown','keydown','hashchange','pagehide','resize']){
  window.addEventListener(action,e=>{
    if(e.type==='keydown'&&!['Escape','PageDown','PageUp','ArrowDown','ArrowUp','Home','End',' '].includes(e.key))return;
    if(e.target.closest?.('#reader-tools')&&!['wheel','keydown'].includes(e.type))return;
    stopDirector();
  },{passive:true,capture:true});
}
$('#open-book').addEventListener('click',stopDirector);
document.addEventListener('visibilitychange',()=>{if(document.hidden)stopDirector()});
if(recording){
  window.sonnetTiming=()=>({
    epoch:directorRoute.epoch,durationMs:directorRoute.durationMs,
    holds:directorRoute.stops.filter(s=>s.holdMs>0&&!['flowers','grid','score','wedding-rings','pairs'].includes(s.action)).map(s=>{
      const start=directorRoute.timeAt(s.y);
      return {start,end:start+s.holdMs};
    }),
    events:journal.map((el,i)=>({second:times[i],text:el.querySelector('small').textContent+' · '+el.querySelector('p').textContent}))
  });
  window.sonnetShot=ms=>directorRoute.at(ms);
  window.sonnetChapters=()=>pageIndex().filter(s=>s.id!=='end').map(({id,top})=>({
    id,ms:Math.min(Math.floor(directorRoute.timeAt(Math.round(top))),Math.ceil(directorRoute.durationMs)-1)
  }));
  readerRoot.classList.add('recording');
  window.sonnetDirectorFrame=async (ms,immediate=false)=>{
    await document.fonts.ready;
    readerRoot.classList.add('directing');
    directorRoute??=measureCut();
    directAt(directorRoute,ms);
    if(immediate){onScroll();flush();return directorRoute.durationMs}
    refresh();
    await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    return directorRoute.durationMs;
  };
}
