let reflected,narrowMoon,moonCount;
const moonBands=all('#moon-ripples rect');
follow($('.moon-trip'),$('.moon-stage'),({progress,width})=>{
  const count=reflectionDetail(Math.min(width,1240),devicePixelRatio,moonBands.length);
  if(moonCount!==count){
    moonCount=count;
    reflected=createReflection(count);
    narrowMoon=safeReflectionOffset(count,224);
    moonBands.forEach((el,i)=>el.style.display=i<count?'':'none');
  }
  const t=screen.matches?progress:1;
  const {cx,cy,r,bands}=reflected(t);
  const offset=innerWidth<=720?narrowMoon:190;
  $('#moon-ripples').setAttribute('transform','translate(-'+offset+' 0)');
  for(const disk of all('#moon-disk,#moon-glow')){
    disk.setAttribute('cx',cx-offset);
    disk.setAttribute('cy',cy);
    disk.setAttribute('r',disk.id==='moon-glow'?r*1.5:r);
  }
  bands.forEach((band,i)=>{
    for(const attr of ['x','y','width','height','opacity'])moonBands[i].setAttribute(attr,band[attr]);
  });
  $('.moon-type').style.setProperty('--split',glide((t-.28)/.49));
});
const trainingShare=419/1689, generatedShare=300169/1048576;
const weave=createLoom([trainingShare,1-trainingShare],[generatedShare,1-generatedShare],400);
const stitches=all('.loom circle');
// Place changing dots between the fixed gold and green runs, keeping the grid continuous.
const threadOrder=weave(0).map(({group},i)=>({i,group}));
const finalGroups=weave(1);
threadOrder.sort((a,b)=>a.group-b.group||finalGroups[a.i].group-finalGroups[b.i].group);
const diffSwitch=$('#loom-diff');
const hiddenText=diffSwitch.textContent;
const gained=new Set(loomDifference([trainingShare,1-trainingShare],[generatedShare,1-generatedShare],400,0).entered);
function setContrast(on){
  diffSwitch.setAttribute('aria-pressed',String(on));
  diffSwitch.textContent=on?(document.documentElement.lang==='en'?'About '+gained.size+' dots · Show all':'约 '+gained.size+' 个点 · 看全部'):hiddenText;
}
let loomProgress=0,loomPosition;
function drawLoom(t){
  const contrast=diffSwitch.getAttribute('aria-pressed')==='true';
  const field=weave(t);
  field.forEach(({x,y},i)=>{
    const {opacity,group}=field[threadOrder[i].i];
    stitches[i].setAttribute('cx',x);
    stitches[i].setAttribute('cy',y);
    stitches[i].setAttribute('fill',group===0?'#c17b20':'#34635d');
    if(contrast){
      stitches[i].style.opacity=gained.has(threadOrder[i].i)?'1':'.13';
      if(gained.has(threadOrder[i].i))stitches[i].setAttribute('fill','#be431d');
    }else stitches[i].style.opacity=opacity;
  });
  const labels=all('.loom-dates div');
  labels[0].style.opacity=1-t*.55;
  labels[1].style.opacity=.45+t*.55;
}
diffSwitch.addEventListener('click',()=>{
  loomPosition=scrollY;
  setContrast(diffSwitch.getAttribute('aria-pressed')!=='true');
  drawLoom(loomProgress);
});
illustration('.loom',t=>{
  if(loomPosition!==undefined&&(scrollY!==loomPosition||recording||activeDirector)){loomPosition=undefined;setContrast(false)}
  loomProgress=t;
  drawLoom(t);
});
const dispatchList=all('[data-hour]');
const overnight=createNightClock(dispatchList.map(el=>el.dataset.hour));
follow($('.late-hours'),$('.midnight-dial'),()=>{
  const y=innerHeight*(innerWidth<=720 ? .56 : .5);
  const centers=dispatchList.map(el=>{const r=el.getBoundingClientRect();return r.top+r.height/2});
  const state=overnight.atSight(centers,y);
  for(const unit of ['hour','minute','second'])$('#late-'+unit).setAttribute('transform','rotate('+state[unit]+')');
  $('.midnight-dial time').textContent=state.label;
  dispatchList.forEach((el,index)=>el.classList.toggle('present',index===state.active));
});
