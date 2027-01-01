const exchange=createCorrespondence(17,[[0,1],[2,3]]);
const ledger=createLedger(626);
const runs=createTrialStrips([47,22],[19,0]);
function illustration(selector,paint){
  const el=$(selector);
  follow(el,el,({top,height})=>paint(screen.matches?unit((innerHeight*.92-top)/(innerHeight*.65+height*.33)):1));
}
illustration('.letters-art',t=>{
  const {dots,letters}=exchange(t);
  all('.letters-art g').forEach((el,i)=>{
    const {x,y,opacity}=dots[i];
    el.setAttribute('transform','translate('+x+' '+y+')');
    el.style.opacity=opacity;
    if(el.lastElementChild.tagName==='text')el.lastElementChild.style.opacity=glide((t-.36)/.15);
  });
  all('.letters-art path').forEach((el,i)=>{
    const {x,y,opacity,angle}=letters[i];
    el.setAttribute('transform','translate('+x+' '+y+') rotate('+angle*180/Math.PI+')');
    el.style.opacity=opacity;
  });
});
const seals=all('.relay-seals i');
illustration('.relay-seals',t=>seals.forEach((el,i)=>{
  const p=glide((t-.095*i)/.18);
  el.style.opacity=String(p);
  el.style.scale=String(1.7-.7*p);
}));
const spreadArt=$('.dictionary-art svg');
let chosenRow,chosenY;
function revealWords(t){
  const {left,right,visible}=ledger.sample(t);
  all('#ink-level rect').forEach((el,i)=>el.setAttribute('height',i?right:left));
  $('#word-total').value=visible;
}
illustration('.dictionary-art',t=>{
  if(chosenRow&&scrollY===chosenY&&!recording&&!activeDirector)return;
  chosenRow=undefined;
  revealWords(t);
});
function pointAtRow(event){
  if(recording||!event.isPrimary)return;
  const xy=new DOMPoint(event.clientX,event.clientY).matrixTransform(spreadArt.getScreenCTM().inverse());
  const row=ledger.atRow(xy.x,xy.y);
  if(!row)return;
  stopDirector();
  chosenY=scrollY;
  chosenRow=row;
  revealWords(row.progress);
}
spreadArt.addEventListener('pointerdown',event=>{
  if(event.button!==0)return;
  spreadArt.setPointerCapture(event.pointerId);
  pointAtRow(event);
});
spreadArt.addEventListener('pointermove',event=>{
  if(spreadArt.hasPointerCapture(event.pointerId))pointAtRow(event);
});
function printTrials(t,other=t){
  const ink=[...runs.sampleInk(t)[0],...runs.sampleInk(other)[1]];
  all('#trial-strips path').forEach((el,i)=>{
    const {base,accent}=ink[i];
    el.style.opacity=String(.46*base+.54*accent);
    el.style.stroke=accent?'rgb('+[36+153*accent,110-21*accent,99-41*accent].join(',')+')':'#246e63';
  });
 }
if(!directObject($('#trial-strips'),printTrials))illustration('#trial-strips',printTrials);
screen.addEventListener('change',()=>{if(!screen.matches)printTrials(1)});
// Unroll the handscroll from the trees to the stage. The photograph that
// follows is the documentary view. Never flatten the two into one image.
const ferry=$('.ferry-scroll');
if(ferry)follow(ferry,ferry.firstElementChild,({progress})=>{
  const u=screen.matches?progress:.67;
  ferry.style.setProperty('--cross-lake',String(glide(u)));
  ferry.style.setProperty('--bank-ink',String(screen.matches?1-glide((u-.64)/.29):1));
});
const albumFrames=all('.lake-stage figure');
const albumAt=createAlbum(albumFrames.length,{continuous:true});
const photoStage=$('.lake-stage');
const photoReel=$('.lake-reel');
let swipe, swallow=false;
photoStage.addEventListener('dragstart',ev=>{if(screen.matches)ev.preventDefault()});
photoStage.addEventListener('pointerdown',ev=>{
  if(!ev.isPrimary||ev.button!==0||!screen.matches||recording)return;
  swallow=false;
  const index=albumFrames.findIndex(frame=>!frame.inert);
  if(index<0)return;
  swipe={id:ev.pointerId,x:ev.clientX,y:ev.clientY,index};
  ev.target.setPointerCapture(ev.pointerId);
});
photoStage.addEventListener('pointercancel',()=>{swipe=undefined});
photoStage.addEventListener('pointerup',ev=>{
  if(ev.pointerId!==swipe?.id)return;
  const start=swipe;
  swipe=undefined;
  const {width,height}=photoStage.getBoundingClientRect();
  if(!width||!screen.matches)return;
  const result=albumSwipe(albumFrames.length,start.index,ev.clientX-start.x,ev.clientY-start.y,width);
  swallow=result.action!=='tap';
  if(result.action!=='turn')return;
  stopDirector();
  const reel=photoReel.getBoundingClientRect();
  const stops=albumStops(albumFrames.length,reel.top+scrollY,reel.height-height);
  if(stops[result.index]!=null)scrollTo({top:stops[result.index],behavior:'instant'});
});
photoStage.addEventListener('click',ev=>{
  if(swallow&&ev.detail){ev.preventDefault();ev.stopPropagation()}
  swallow=false;
},true);
follow($('.lake-reel'),$('.lake-stage'),({top,travel})=>{
  const states=albumAt(unit(-top/Math.max(1,travel)));
  albumFrames.forEach((el,i)=>{
    const {opacity,active,scale,x,y}=states[i];
    el.style.opacity=screen.matches?opacity:1;
    el.inert=screen.matches&&!active;
    el.style.transform=screen.matches?'translate('+x+'%,'+y+'%) scale('+scale+')':'';
  });
});
const artLayer=$('#art-layer');
function showDiagram(active){
  $('.botanical').classList.toggle('tracing',active);
  artLayer.setAttribute('aria-pressed',String(active));
  artLayer.textContent=active?localText('回到原画','View painting'):localText('叠上十五个字','Show the 15 characters');
}
artLayer.addEventListener('click',()=>showDiagram(!$('.botanical').classList.contains('tracing')));
for(const el of all('.botanical svg,.petal-actions,#trace,#punctuation'))el.addEventListener('click',()=>showDiagram(true));
trace.addEventListener('input',()=>showDiagram(true));
