// Each take keeps a single composition. Manual input and frame capture
// sample the same positions. An edit can change duration without reflow.
const performed = new Map();
const clockedCuts=new Map();
let clockCue=null;
function performClock(route,ms,stop){
  // A frame boundary can pass while the browser rounds both positions
  // to the same pixel. Read the clock directly for the two timed replies.
  const draw=clockedCuts.get(stop.action);
  clockCue=draw?{draw,elapsed:ms-route.timeAt(stop.y),hold:stop.holdMs}:null;
  if(draw&&(stop.action!=='answer'||clockCue.elapsed<=clockCue.hold))draw(clockCue);
}

// Where two full-frame sets touch, keep both horizons still. The next
// exposure travels across the frame from the illustration toward the type.
// Use document positions, never a second, independently timed transition.
const overlaps=new Map();
const bridgeStages=new Map();
const cafeSequence=all('[data-motion="teahouse"],[data-motion="cafeinvite"],[data-motion="petalread"],[data-motion="cafeclock"]');
let releaseLayers;
const needsOwnJoin=section=>section.matches('.dc-trip,[data-local-join]')||section.closest('[data-local-join]');
function joinSubject(section){
  return section.dataset.motion||section.dataset.reveal||section.dataset.subject||section.classList[0];
}
function mapOverlaps(){
  releaseLayers?.();
  releaseLayers=null;
  overlaps.clear();
  const tracks=all('.class-trip,[data-wait-join],.duet-trip,.thread-trip');
  for(const section of tracks){
    if(bridgeStages.has(section)||performed.has(section)||needsOwnJoin(section)||
      (section.closest('[data-own-camera]')&&!section.hasAttribute('data-wait-join')))continue;
    const stage=section.querySelector(':scope > :is(.class-stage,.duet-stage,.thread-stage)');
    if(!stage)continue;
    bridgeStages.set(section,stage);
    follow(section,stage,state=>{
      if(!screen.matches||!state.travel){clearJoin(section,stage);return}
      expose(section,stage,state);
    });
  }
  if(!screen.matches)return;
  const sequence=[...new Set([...performed.keys(),...bridgeStages.keys()])].filter(el=>el.isConnected&&!needsOwnJoin(el));
  sequence.sort((a,b)=>a.compareDocumentPosition(b)&4?-1:1);
  let prior,bottom,frame;
  for(const section of sequence){
    const stage=performed.get(section)?.stage||bridgeStages.get(section);
    const {top,bottom:end,width}=section.getBoundingClientRect();
    const {height}=stage.getBoundingClientRect();
    const gap=Math.max(0,top-bottom);
    if(!height||Math.abs(width-innerWidth)>28||end-top<=height||Math.abs(height-innerHeight)>Math.max(2,innerHeight*.135)){
      prior=null;
      continue;
    }
    // Small blank gutters absorb the beginning and end of a movement.
    // A real intervening document or control always keeps its own space.
    if(prior&&Math.abs(height-frame)<2&&top-bottom>=-1&&gap<frame*.151){
      const kind=joinFor(joinSubject(prior),joinSubject(section),prior.dataset.view==='return');
      overlaps.set(prior,{...overlaps.get(prior),next:section,gap,kind});
      overlaps.set(section,{prev:prior,before:gap});
    }
    prior=section;
    bottom=end;
    frame=height;
  }
  // The café paints its own dissolves. It uses the same overlapping
  // stages without adding another wipe or a new director stop.
  for(let i=1;i<cafeSequence.length;i++){
    const a=cafeSequence[i-1],b=cafeSequence[i];
    overlaps.set(a,{...overlaps.get(a),next:b,dissolve:true});
    overlaps.set(b,{prev:a,fadeIn:true});
  }
  const links=[[region,$('#textbook')]];
  for(const [from,edge] of overlaps)if(edge.next)links.push([from,edge.next]);
  releaseLayers=connectStages(links);
}
function clearJoin(section,stage){
  if(!screen.matches||!overlaps.has(section))pinStage(section,stage);
  if(!section.hasAttribute('data-join'))return;
  section.removeAttribute('data-join');
  if(section.hasAttribute('data-paper-turn'))stage.style.removeProperty('clip-path');
  for(const key of ['mask-image','--join-ink'])stage.style.removeProperty(key);
}
function expose(section,stage,{top,height,width,travel}){
  const edge=overlaps.get(section);
  const entered=!!edge?.prev||section.id==='textbook';
  const visible=top<height&&top>-travel-height;
  pinStage(section,stage,visible&&entered&&(top>=-travel||!!edge?.next),
    visible&&!!edge?.next&&(top<=0||entered));
  if(entered&&!edge?.fadeIn&&top>0&&top<height){
    const phase=unit((height-top)/(height-(edge?.before||0)));
    section.dataset.join='in';
    stage.style.setProperty('--join-ink',glide((phase-.61)/.33));
    stage.style.removeProperty('mask-image');
  }else if(edge?.next&&!edge.dissolve&&top<-travel&&top>-travel-height){
    const distance=-top-travel;
    const phase=unit((distance-edge.gap)/(height-edge.gap));
    stage.style.setProperty('--join-ink',1-glide((phase-.29)/.29));
    section.dataset.join='out';
    if(section.hasAttribute('data-paper-turn')){
      const fold=leaf(width,height,glide(phase));
      stage.style.clipPath=polygon(fold.face);
      stage.style.setProperty('--fold-angle',90+Math.atan2(fold.ny,fold.nx)*180/Math.PI+'deg');
      stage.style.setProperty('--fold-seam',fold.offset+'px');
      stage.lastElementChild.style.clipPath=polygon(fold.reverse);
    }else stage.style.maskImage=joinMask(edge.kind,glide(phase),width<=720||width<height*.8);
  }else clearJoin(section,stage);
}
function addTake(section,stage,plan,paint) {
  performed.set(section,{stage,plan});
  follow(section,stage,state=>{
    if(!screen.matches||!state.travel||!performed.has(section)||!plan.length){clearJoin(section,stage);return}
    expose(section,stage,state);
    const {progress,width,height}=state;
    if(state.top>innerHeight||state.top+state.travel+height<0)return;
    paint(progress*plan.at(-1)[0],width,height);
  });
}
function collectStageRanges(ranges,nearY){
  if(nearY!=null)for(const [section,stage] of bridgeStages){
    const edge=overlaps.get(section);
    if(!edge?.next||edge.dissolve)continue;
    const bottom=section.getBoundingClientRect().bottom+scrollY;
    if(nearY>=bottom-innerHeight-2&&nearY<=bottom+edge.gap+2){
      ranges.push([{y:Math.round(bottom-stage.getBoundingClientRect().height)},{y:Math.round(bottom+edge.gap)}]);
    }
  }
  for(const [section,{stage,plan}] of performed){
    if(plan.length<2)continue;
    const {top,height}=section.getBoundingClientRect();
    if(nearY!=null&&(nearY<top+scrollY-2||nearY>top+scrollY+height+(overlaps.get(section)?.gap||0)+2))continue;
    const travel=height-stage.getBoundingClientRect().height;
    if(travel<=plan.length*2)continue;
    const range=placeShots(plan,top+scrollY,travel);
    if(nearY!=null&&overlaps.get(section)?.next)
      range.push({y:Math.round(top+scrollY+height+overlaps.get(section).gap),action:'join'});
    ranges.push(range);
  }
}

{
  const root=$('#textbook'),stage=$('.shift-stage');
  const die=painter($('.engine-plate canvas'),paintDie);
  const words=all('.shift-words>div'),clock=$('.shift-clock');
  const plate=$('.engine-plate');
  const swatches=all('.proof-ink>div');
  const draft=words[5],stamp=draft.querySelector('time');
  function printSecond({elapsed,hold}){
    const age=elapsed-hold;
    draft.style.visibility="hidden";
    stamp.style.opacity=0;
    clock.lastElementChild.textContent=19+Math.max(0,Math.min(2,Math.floor(age/1000)));
    words[4].style.opacity=1-glide(age/330);
    clock.style.opacity=glide((age-300)/380)*(1-glide((age-2680)/320));
  }
  function fileDraft(){
    clock.style.opacity=0;
    words[4].style.opacity=0;
    draft.style.visibility="visible";
    stamp.style.opacity=1;
  }
  screen.addEventListener('change',()=>{
    if(screen.matches)return;
    for(const el of [...words,stamp,clock,plate,...swatches]){
      el.inert=false;
      for(const key of ['opacity','transform','visibility'])el.style.removeProperty(key);
    }
  });
  clockedCuts.set('post-time',printSecond);
  clockedCuts.set('draft-time',fileDraft);
  addTake(root,stage,shiftPlan(inEnglish,isShort),(x,w,h)=>{
    const warm=glide((x-3.12)/.58);
    const turn=glide((x-4.23)/.65);
    stage.style.setProperty('--warmth',warm);
    stage.style.setProperty('--travel-book',turn);
    stage.style.setProperty('--swan-near',String(1+unit(x-5)*.37));
    if(warm<1)die(w,h,x<=1?x*.35:x<2?.35+(x-1)*.43:Math.min(1,.78+.22*(x-2)));
    plate.style.opacity=1-warm;
    plate.style.transform='scale('+(1+.08*glide((x-2)/1.5))+')';
    for(const [i,word] of words.entries()){
      const a=i===5?.24:.37;
      const b=i===4?.16:.38;
      const opacity=glide((x-i+a)/a)*(1-glide((x-i-(i===4?.015:.18))/b));
      word.style.opacity=opacity;
      word.style.transform='translateY('+((i-x)*2.6)+'svh)';
      word.inert=opacity<.04;
    }
    for(const [i,patch] of swatches.entries()){
      patch.style.opacity=glide((x-3.46-i*.065)/.2)*(1-glide((x-4.1)/.46));
    }
    const focus=glide((x-4.30)/.18)*(1-glide((x-4.63)/.18));
    clock.style.opacity=focus;
    clock.lastElementChild.textContent=19+secondAt(x-4);
    draft.style.visibility="visible";
    stamp.style.opacity=1;
    if(clockCue?.draw===printSecond||clockCue?.draw===fileDraft)clockCue.draw(clockCue);
  });
}

{
  const root=$('.return-water'),stage=$('.return-horizon');
  const water=painter(stage.querySelector('canvas'),(ctx,w,h,t)=>{
    paintReeds(ctx,w,h,t);
    paintWake(ctx,w,h,unit((t-.67)/.3));
  });
  const [a,b]=all('.return-water .vow-pair p'),year=stage.querySelector('.year-imprint');
  function wait(){b.style.opacity=0;a.style.opacity=1}
  function answer(){b.style.opacity=1;a.style.opacity=.5}
  clockedCuts.set('proposal',wait);
  clockedCuts.set('answer',answer);
  addTake(root,stage,waitPlan(isShort),(x,w,h)=>{
    const echo=glide((x-1.25)/.68);
    const arrive=x>=.9995?1:0;
    stage.style.setProperty('--move',String(x/2));
    a.style.opacity=(1-.5*arrive)*(1-glide((x-1.06)/.4));
    b.style.opacity=arrive*(1-glide((x-1.18)/.49));
    year.style.opacity=echo;
    year.style.transform='scale(calc(var(--depth) * '+(.92+.08*echo)+'))';
    water(w,h,x<=1?.56*x:.56+.44*(x-1));
    // The midpoint can fall either side of a physical pixel. Reapply the
    // timed edge after the scroll paint, including the first reply frame.
    if(clockCue?.draw===wait)wait();
    else if(clockCue?.draw===answer&&clockCue.elapsed<=clockCue.hold)answer();
  });
  screen.addEventListener('change',()=>{if(!screen.matches)for(const el of [a,b])el.removeAttribute('style')});
}

// Both episodes use the same input clock. Only this edition knows which
// optical stops belong to the current composition.
if(!recording){
  let flight=0;
  const cancel=()=>{cancelAnimationFrame(flight);flight=0};
  const busy=()=>!screen.matches||activeDirector||document.hidden||!!document.querySelector('dialog[open]');
  function landing(sample){
    const ranges=stagedRanges(sample.origin);
    const range=ranges.find(r=>Math.min(sample.y,sample.origin)>=r[0].y&&Math.max(sample.y,sample.origin)<=r.at(-1).y);
    if(!range)return;
    const cues=range.filter((s,i)=>s.action!=='pull'||i===range.length-1||range[i+1]?.action==='join');
    const stops=cues.map(s=>s.y);
    if(!stops.some(y=>Math.abs(y-sample.origin)<=1))return;
    return settleShot({...sample,stops,viewport:innerHeight});
  }
  readerCamera=createStoryCamera({
    enabled:()=>!busy(),landing,repaint:onScroll,exclude:'#reader-tools',cancelLocal:cancel
  });
  screen.addEventListener('change',readerCamera.reset);
  // The two page-turn links perform the same movement as a gesture.
  // A reader following the second link should also see the missing years.
  for(const link of all('#sonnet-reader .tail a,#sonnet-reader .advance')){
    link.addEventListener('click',event=>{
      if(busy()||event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.altKey||event.shiftKey)return;
      const target=document.getElementById(link.hash.slice(1));
      if(!target)return;
      const y=Math.round(target.getBoundingClientRect().top+scrollY);
      if(y<=scrollY)return;
      event.preventDefault();
      cancel();
      const before=scrollY;
      const interval=link.hash==='#report-title'?Math.round(y*.75):null;
      const pause=interval>before?1040:0;
      const turn={from:before,to:pause?interval:y,duration:pause?970:1070};
      const last=pause?{from:interval,to:y,duration:1040}:null;
      const start=performance.now();
      let pos=before;
      function advance(now){
        if(busy()||Math.abs(scrollY-pos)>1){cancel();return}
        const elapsed=now-start,tail=elapsed-turn.duration-pause;
        const next=last&&tail>0?settlePosition(last,tail):settlePosition(turn,elapsed);
        scrollTo({top:next,behavior:'instant'});
        pos=scrollY;
        if(tail<(last?.duration??0))flight=requestAnimationFrame(advance);
        else{flight=0;location.hash=link.hash}
      }
      flight=requestAnimationFrame(advance);
    });
  }
}
