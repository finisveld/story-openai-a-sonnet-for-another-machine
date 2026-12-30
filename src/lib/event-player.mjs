const chronicle = $('.chronicle');
const journal = all('.journal li');
const times = journal.map(el=>Number(el.dataset.sec));
const playEvents = $('#play-events');
const seekEvents = $('#event-seek');
const playback = createEventClock(times);
const eventTarget = createEventNavigator(times);
const previousEvent = $('#prior-event'), nextEvent = $('#next-event');
const column = $('.clock-column');
let expectedScroll, eventRequest, showing, playing=false;

function eventGeometry(){
  const sight = innerWidth<=720 ? column.getBoundingClientRect().height+innerHeight*.2 : innerHeight*.5;
  const centers=journal.map(item=>{
    const rect=item.getBoundingClientRect();
    return rect.top+scrollY+rect.height*.5;
  });
  return {centers,sight};
}
function showTime(state){
  showing=state;
  const {elapsed,index} = state;
  showRelay(elapsed);
  const s = Math.floor(elapsed);
  const time=16*3600+15*60+39+s;
  $('#now').textContent = [Math.floor(time/3600),Math.floor(time%3600/60),time%60].map(n=>String(n).padStart(2,'0')).join(':');
  $('#elapsed').textContent=s+(document.documentElement.lang==='en'?' / 213 s':' / 213 秒');
  $('#clock-arc').setAttribute('stroke-dasharray',elapsed+' 213');
  $('#minute-hand').setAttribute('transform','rotate('+(elapsed/213*360)+')');
  journal.forEach((item,i)=>{item.classList.toggle('current',i===index);item.classList.toggle('ahead',i>index)});
  previousEvent.setAttribute('aria-disabled',String(elapsed<=0));
  nextEvent.setAttribute('aria-disabled',String(elapsed>=times.at(-1)));
  seekEvents.value=String(s);
  seekEvents.setAttribute('aria-valuetext',document.documentElement.lang==='en'?s+' s · '+(index+1)+' / '+times.length:s+' 秒，第 '+(index+1)+' 条，共 '+times.length+' 条');
  const caption=document.documentElement.lang==='en'?(playing?'Pause':s===213?'Replay':s===0?'Play in real time':'Resume'):playing?'暂停':s===213?'从头播放':s===0?'按原速播放':'继续播放';
  if(playEvents.textContent!==caption) playEvents.textContent=caption;
}
function pose(state){
  const {centers,sight}=eventGeometry();
  const top=createDispatchTrack(centers.map(c=>Math.round(c-sight)),times).positionAt(state.elapsed);
  scrollTo({top,behavior:'instant'});
  expectedScroll=scrollY;
  playing=state.playing;
  showTime(state);
}
function advanceEvents(){
  pose(playback.sample(performance.now()));
  if (playing) eventRequest=requestAnimationFrame(advanceEvents);
}
function pauseEvents(){
  if (!playing) return;
  cancelAnimationFrame(eventRequest);
  playing=false;
  showTime(playback.pause(performance.now()));
}
playEvents.addEventListener('click',()=>{
  if (playing) return pauseEvents();
  const now=performance.now();
  playback.seek(showing?.elapsed||0,now);
  playback.play(now);
  advanceEvents();
});
for(const [control,direction] of [[previousEvent,-1],[nextEvent,1]]){
  control.addEventListener('click',()=>{
    if(control.getAttribute('aria-disabled')==='true')return;
    pauseEvents();
    const target=eventTarget(showing?.elapsed??0,direction);
    const state=playback.seek(target,performance.now());
    pose(state);
    $('#event-summary').textContent=journal[state.index].innerText;
  });
}
seekEvents.addEventListener('input',()=>{
  const t = seekEvents.valueAsNumber;
  pauseEvents();
  pose(playback.seek(t,performance.now()));
});
document.addEventListener('visibilitychange',()=>{if(document.hidden) pauseEvents()});
window.addEventListener('pagehide',pauseEvents);
window.addEventListener('resize',()=>{pauseEvents();expectedScroll=undefined;});
for (const ev of ['wheel','touchstart','pointerdown','keydown']){
  window.addEventListener(ev,e=>{
    if (ev!=='wheel' && e.target.closest?.('.transport') && !(ev==='keydown' && e.key==='Tab')) return;
    if (ev==='keydown' && !['ArrowDown','ArrowUp','PageDown','PageUp','Home','End',' ','Tab'].includes(e.key)) return;
    pauseEvents();
  },{passive:true});
}
follow(chronicle,column,()=>{
  if (scrollY===expectedScroll) return;
  pauseEvents();
  expectedScroll=undefined;
  const {centers,sight}=eventGeometry();
  const elapsed=createDispatchTrack(centers.map(c=>Math.round(c-sight)),times).secondsAt(scrollY);
  showTime({elapsed,index:times.findLastIndex(t=>t<=elapsed)});
});
