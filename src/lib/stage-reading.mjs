// Keep text on its register while the subject moves independently.
{
  const indexed=new Set(registerLines.map(link=>link.hash.slice(1)));
  const excluded='[data-own-camera],.class-trip,.ec-flat,.sample-leaf,.chronicle,details,dialog,#sources,#register,.postal-stage,.source-list';
  const node=cls=>{const el=document.createElement('div');el.className=cls;return el};
  let current='';
  const seen=new Map();
  const mounts=[];
  const readings=all('main [id],main .copy');
  for(const copy of readings){
    if(indexed.has(copy.id))current=copy.id;
    const set=setFor(current);
    if(!set||!copy.matches('div.copy')||copy.closest(excluded))continue;
    const blocks=[...copy.children].filter(el=>!el.matches('.leaf-margin'));
    if(!blocks.length||!blocks.every(el=>el.matches('p,h2,h3,time,blockquote'))||
       copy.querySelector('a,button,input,summary,canvas,svg,.take,.time-quote,.flower-post,[hidden],[id]'))continue;
    const groups=[];
    let prefix=[];
    for(const el of blocks){
      if(el.matches('time,.rubric')){prefix.push(el);continue}
      groups.push([...prefix,el]);prefix=[];
    }
    if(!groups.length||prefix.length)continue;
    if(groups.length===1&&(!copy.matches('.flow-copy')&&!blocks[0].matches('.fine')||finalReadMs(copy.textContent,readerRoot.lang)<4200))continue;
    const index=seen.get(current)||0;
    seen.set(current,index+1);
    const root=node('reading-take'),stage=node('reading-window'),field=node('reading-landscape');
    const image=node('reading-plane'),action=node('reading-action');
    root.dataset.subject=set;
    root.dataset.takes=current;
    root.dataset.view=index%2?'return':'arrival';
    root.style.setProperty('--span',(groups.length*52-14)+'svh');
    root.style.setProperty('--chapter-offset',String(index));
    field.setAttribute('aria-hidden','true');
    const project=composeSubject(root,action,groups,index);
    field.append(image,action);
    copy.before(root);
    stage.append(field,copy);root.append(stage);
    const times=groups.map(g=>finalReadMs(g.map(el=>el.textContent.trim()).join('\n'),readerRoot.lang));
    const plan=readingPlan(times);
    const stageData={root,stage,copy,groups,plan};
    mounts.push(stageData);
    function draw(x,width,height){
      if(!root.classList.contains('has-focus'))return;
      const u=unit(x/(groups.length-.5));
      const pos=focalPosition(x,groups.length);
      project(u,pos,width,height);
      field.style.setProperty('--journey',String(u));
      const active=Math.round(pos);
      for(const [i,g] of groups.entries()){
        const dist=Math.min(1,Math.abs(i-pos));
        const ink=1-glide((dist-.06)/.45);
        for(const el of g){
          el.style.setProperty('--density',ink);
          el.style.pointerEvents=ink<.5?'none':'';
          el.style.setProperty('--turn',String(Math.max(-1,Math.min(1,i-pos))));
        }
      }
      if(root.dataset.beat!==String(active))root.dataset.beat=active;
    }
    stageData.draw=draw;
  }
  function frameReadings(){
    for(const {root} of mounts) root.classList.toggle('has-focus',screen.matches);
    const portrait=matchMedia('(max-width:720px),(max-aspect-ratio:4/5)').matches;
    const valid=mounts.map(({stage,groups})=>{
      const max=stage.offsetHeight*(portrait?.52:.68);
      const offsets=groups.map(g=>{
        const start=g[0].offsetTop,end=g.at(-1).offsetTop+g.at(-1).offsetHeight;
        return {g,shift:-Math.round((start+end)/2),fits:end-start<=max};
      });
      return screen.matches&&max>0&&offsets.every(v=>v.fits)?offsets:null;
    });
    for(const [i,item] of mounts.entries()){
      const {root,stage,plan,draw}=item;
      root.classList.toggle('has-focus',!!valid[i]);
      if(valid[i])for(const {g,shift} of valid[i])for(const el of g)el.style.setProperty('--line-register',shift+'px');
      else for(const el of item.copy.children)el.style.pointerEvents='';
      if(!valid[i])performed.delete(root);
      else if(!item.bound){addTake(root,stage,plan,draw);item.bound=true}
      else performed.set(root,{stage,plan});
    }
    mapOverlaps();
    refresh();
  }
  frameReadings();
  document.fonts.ready.then(frameReadings);
  window.addEventListener('resize',frameReadings);
  screen.addEventListener('change',frameReadings);
}
