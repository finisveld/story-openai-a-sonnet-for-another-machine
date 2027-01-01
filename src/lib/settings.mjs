const toolsPanel=mountPreferences($('#reader-tools'),$('#settings'),$('#preferences'),all('.branch button'));
const recording=location.protocol==='file:' && new URLSearchParams(location.search).has('studio');
// The unsent line falls silent on the page. Do not change the reader's preference.
let setReplyLevel=()=>{},scheduleIdentSound=()=>{};
const musicSwitch=$('#music');
const musicState=$('#music-state');
if(!recording && !musicSwitch.disabled){
  const key='finisveld.story.music';
  const files=JSON.parse($('#score-files').textContent);
  let current=$('#score-audio'), outgoing=null, selected, score, frame=0, fadeFrame=0;
  let waiting=false, enabled=true, failed=false, generation=0, pending=false;
  let replyLevel=1, blend=1;
  // Load the short cue during the title, never on a direct chapter jump.
  const markAudio=new Audio();
  markAudio.preload='auto';
  function mix(){
    const level=(selected?.gain??0)*blend;
    current.volume=selected?.key==='farewell'&&selected.id!=='sources'?level*replyLevel:level;
  }
  setReplyLevel=value=>{
    if(replyLevel===value)return;
    replyLevel=value;
    mix();
  };
  try{enabled=device?.getItem(key)!=='off'}catch{}
  function indicate(){
    musicSwitch.setAttribute('aria-checked',String(enabled));
    musicState.textContent=failed?localText('点击重试','Retry'):
      !enabled?localText('已关闭','Off'):waiting?localText('轻触页面播放','Tap to start'):
      current.paused?localText('已开启','On'):localText('播放中','Playing');
    musicSwitch.dataset.tip=localText('音乐 · ','Music · ')+musicState.textContent;
  }
  function release(player){
    player.pause();
    player.removeAttribute('src');
    player.load();
  }
  function finishFade(){
    cancelAnimationFrame(fadeFrame);
    if(outgoing)release(outgoing);
    outgoing=null;
  }
  function stopMusic(){
    generation++;pending=false;finishFade();
    current.pause();blend=1;mix();indicate();
  }
  function play(){
    if(selected?.id==='ident'&&(identClock===null||!screen.matches))return indicate();
    if(!enabled||document.hidden||!selected?.key||pending||current.ended||!current.paused)return indicate();
    const ticket=++generation;
    pending=true;
    current.play().then(()=>{
      if(ticket!==generation)return;
      pending=false;waiting=failed=false;indicate();
    },err=>{
      if(ticket!==generation)return;
      pending=false;
      waiting=err.name==='NotAllowedError';
      failed=!waiting&&err.name!=='AbortError';
      if(failed)enabled=false;
      indicate();
    });
  }
  function changeCue(next){
    if(!next||next.id===selected?.id)return;
    const first=!selected;
    const hardCut=next.id==='ident'||selected?.id==='ident';
    generation++;pending=false;finishFade();
    const prior=current, previousVolume=current.volume;
    if(!first){
      current=next.id==='ident'?markAudio:new Audio();
      current.id='score-audio';
      current.preload='none';
      prior.replaceWith(current);
      prior.removeAttribute('id');
      if(hardCut||prior.paused||prior.ended||!enabled)release(prior);
      else outgoing=prior;
    }
    selected=next;
    current.dataset.cue=next.id;
    current.loop=next.loop;
    blend=outgoing?0:1;mix();
    if(next.id==='report-title'&&!markAudio.hasAttribute('src'))markAudio.src=files.ident;
    if(next.key&&current.getAttribute('src')!==files[next.key])current.src=files[next.key];
    if(next.id==='ident'&&identClock!==null)current.currentTime=identClock/1000;
    current.onended=indicate;
    const start=performance.now();
    function fade(now){
      const u=Math.min(1,Math.max(0,(now-start)/crossfadeMs));
      outgoing.volume=previousVolume*Math.cos(u*Math.PI/2);
      blend=Math.sin(u*Math.PI/2);mix();
      if(u<1)fadeFrame=requestAnimationFrame(fade);
      else finishFade();
    }
    if(outgoing)fadeFrame=requestAnimationFrame(fade);
    play();
  }
  // Scrubbing and direct links stay quiet. Play resumes on the exact pose.
  scheduleIdentSound=ms=>{
    if(ms===null){
      if(selected?.id==='ident')stopMusic();
      return;
    }
    if(selected?.id!=='ident')sample();
    if(selected?.id==='ident'&&enabled&&current.paused&&!pending&&!waiting){
      current.currentTime=ms/1000;
      play();
    }
  };
  function sample(){
    frame=0;
    const y=Math.max(0,scrollY)+.75;
    // A jump over the entire shot must also restore the upstream cue.
    if(y<replyStart)setReplyLevel(1);
    changeCue(score.at(y));
  }
  let replyStart=Infinity;
  function measure(){
    const points=pageIndex().map(({id,top})=>({id,y:top})).filter((p,i,a)=>!i||p.y>a[i-1].y);
    replyStart=points.find(point=>point.id==="nine-minutes")?.y??Infinity;
    score=scorePath(points,cuesFor(isShort));
    sample();
  }
  function toggle(on){
    enabled=on;waiting=failed=false;
    if(!on)return stopMusic();
    blend=1;mix();
    if(current.ended)current.currentTime=0;
    play();
  }
  musicSwitch.addEventListener('click',()=>{
    toggle(!enabled);
    try{device?.setItem(key,enabled?'on':'off')}catch{}
  });
  function unlock(e){
    if(!enabled||!current.paused||current.ended||musicSwitch.contains(e.target)||e.repeat||e.ctrlKey||e.altKey||e.metaKey)return;
    play();
  }
  for(const action of ['pointerdown','pointerup','keydown','click'])document.addEventListener(action,unlock,true);
  window.addEventListener('scroll',()=>{if(!frame)frame=requestAnimationFrame(sample)},{passive:true});
  window.addEventListener('pagehide',stopMusic);
  window.addEventListener('pageshow',play);
  document.addEventListener('visibilitychange',()=>document.hidden?stopMusic():play());
  window.addEventListener('storage',e=>{if(e.key===key)toggle(e.newValue!=='off')});
  new ResizeObserver(measure).observe(document.body);
  measure();
}
