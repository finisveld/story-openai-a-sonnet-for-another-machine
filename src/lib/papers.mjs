// Long edition only. The visitor can interrupt any gesture by hand.
const wheelNodes=all('.time-wheel span');
function windClock(u){
  dialRows(36,u,{linear:true}).forEach(({current,next,offset},i)=>{
    const strip=wheelNodes[i];
    strip.firstElementChild.textContent=current;
    strip.lastElementChild.textContent=next;
    strip.style.transform='translateY('+(-50*offset)+'%)';
  });
}
directObject($('.translation-time'),windClock);
const inkRows=all('.parallel-proof>div').map(sheet=>{
  const {sampleBalanced:sample}=proofRows(Number(sheet.dataset.total),Number(sheet.dataset.paired),11);
  const sorts=[...sheet.querySelectorAll('svg g')];
  return t=>sample(t).forEach((opacity,i)=>sorts[i].style.opacity=opacity);
});
directObject($('.parallel-proof'),(a,b)=>{inkRows[0](a);inkRows[1](b)});
screen.addEventListener('change',()=>{if(!screen.matches){windClock(1);inkRows.forEach(f=>f(1))}});
const firstNames=all('.first-print li');
follow($('.first-pass'),$('.first-print'),({progress})=>{
  const index=screen.matches?Math.round(unit((progress-.035)/.89)*(firstNames.length-1)):firstNames.length-1;
  $('.first-print output').textContent=firstNames[index].firstElementChild.textContent;
  $('.first-print i').textContent=firstNames[index].lastElementChild.textContent;
  firstNames.forEach((el,i)=>{el.classList.toggle('fresh',i===index);el.style.opacity=i<=index?1:.21});
});
const caseSvg=$('.case-art svg');
const caseCells=all('.case-art svg g');
const cases=pairCase(17);
const lampNames=all('.case-art [data-lamp]');
let litCell=-1;
function lightCell(i){
  if(i<0||i===litCell)return;
  caseCells[litCell]?.classList.remove('lit');
  caseCells[i].classList.add('lit');
  litCell=i;
  const {pair,kisses}=caseCells[i].dataset;
  const [left,right]=pair.split(' × ');
  lampNames[0].textContent=left;
  lampNames[1].textContent=right;
  $('.case-art output').textContent=kisses;
}
function pointCell(e){
  const xy=new DOMPoint(e.clientX,e.clientY).matrixTransform(caseSvg.getScreenCTM().inverse());
  lightCell(cases.near(xy.x,xy.y,.54));
}
caseSvg.addEventListener('pointermove',e=>{if(e.pointerType==='mouse'&&!activeDirector)pointCell(e)});
caseSvg.addEventListener('click',pointCell);
const pairWeights=caseCells.map(el=>Number(el.dataset.kisses));
const pairAt=cases.compileTour(pairWeights);
const walkPair=cases.compileWalk(pairWeights);
for(const name of lampNames){
  name.disabled=false;
  name.addEventListener('click',()=>{
    stopDirector();
    lightCell(walkPair(litCell,Number(name.dataset.lamp)));
  });
}
function lightPairs(t){lightCell(pairAt(t))}
lightPairs(1);
const drawerButtons=all('.drawer-board button');
const typePieces=all('.sorts b');
const typeFrame=letterDrawer(typePieces.map(el=>el.textContent),drawerButtons.map(el=>[...el.dataset.letters]),11);
let lastDrawer=-1,drawerAnim=0,drawerY,drawerPose;
function renderDrawer(layout,to){
  drawerPose=layout;
  drawerPose.forEach(({x,y,opacity},i)=>{
    const glyph=typePieces[i];
    glyph.style.transform='translate('+x*100+'%,'+y*100+'%)';
    glyph.style.opacity=opacity;
  });
  drawerButtons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===to)));
  lastDrawer=to;
}
drawerButtons.forEach((button,i)=>button.addEventListener('click',()=>{
  stopDirector();
  drawerY=scrollY;
  cancelAnimationFrame(drawerAnim);
  const start=performance.now(),from=drawerPose??lastDrawer;
  const tick=now=>{
    const t=screen.matches?unit((now-start)/660):1;
    renderDrawer(Array.isArray(from)?typeFrame.resume(from,i,t):typeFrame(from,i,t),i);
    if(t<1)drawerAnim=requestAnimationFrame(tick);
  };
  tick(start);
}));
follow($('.drawer-path'),$('.drawer-board'),({progress})=>{
  const manual=screen.matches&&!recording&&!activeDirector;
  if(manual&&drawerY===scrollY)return;
  const handback=manual&&drawerY!==undefined&&drawerPose;
  drawerY=undefined;
  cancelAnimationFrame(drawerAnim);
  const pos=screen.matches?unit((progress-.04)/.9)*6:0;
  const a=Math.floor(pos),t=unit((pos-a-.55)/.45);
  const to=Math.min(6,a+(t>0?1:0)),target=typeFrame(a,to,t);
  if(!handback){renderDrawer(target,to);return}
  const started=performance.now();
  function reconcile(now){
    const u=unit((now-started)/180);
    renderDrawer(typeFrame.blend(handback,target,u),to);
    if(u<1)drawerAnim=requestAnimationFrame(reconcile);
  }
  reconcile(started);
});
