const arrivalNodes=all('.arrival');
const relay=createRelay(times,journal.map(row=>Number(row.dataset.lane)));
const lanePlot=$('.message-lanes svg');
const lanePoints=arrangeMarks(relay.marks);
lanePlot.addEventListener('click',event=>{
  const rect=lanePlot.getBoundingClientRect();
  const index=nearestArrival(lanePoints,event.clientX-rect.x,event.clientY-rect.y,rect.width,rect.height);
  if(index<0||recording)return;
  stopDirector();
  pauseEvents();
  pose(playback.seek(times[index],performance.now()));
  $('#event-summary').textContent=journal[index].innerText;
});
function showRelay(elapsed){
  const view=relay.sample(elapsed);
  $('#relay-head').setAttribute('transform','translate('+view.x+' 0)');
  view.states.forEach(({active,pulse,opacity},i)=>{
    const el=arrivalNodes[i];
    el.firstElementChild.setAttribute('r',String((active?1.5:1)*Number(el.dataset.radius||6)));
    el.firstElementChild.style.opacity=opacity;
    el.lastElementChild.setAttribute('r',10+13*(1-pulse));
    el.lastElementChild.style.opacity=pulse;
  });
}
const dispatchNote=$('#dispatch-note');
for(const item of journal){
  item.querySelector('button').addEventListener('click',()=>{
    stopDirector();
    pauseEvents();
    dispatchNote.firstElementChild.replaceChildren(item.querySelector('template').content.cloneNode(true));
    dispatchNote.showModal();
  });
}
function studyObject(selector,draw){
  const el=$(selector);
  follow(el,el,({top,height})=>draw(screen.matches?glide((innerHeight*.92-top)/(innerHeight*.61+height*.32)):1));
}
const postRun=createPostRun(4);
const postBlocks=all('.post-block');
let postProgress=1;
const postalArt=$('.postal-stage svg');
const homes=all('.stationary-mail rect');
function selectEnvelope(index){
  postBlocks.forEach((block,i)=>{
    block.classList.toggle('chosen',i===index);
    homes[i].classList.toggle('chosen',i===index);
  });
}
postalArt.addEventListener('click',event=>{
  const m=postalArt.getScreenCTM();
  if(!m)return;
  const xy=new DOMPoint(event.clientX,event.clientY).matrixTransform(m.inverse());
  const index=postRun.hit(postProgress,xy.x,xy.y,Math.max(0,19/Math.hypot(m.a,m.b)-19));
  if(index>=0)stopDirector();
  selectEnvelope(index>=0&&!postBlocks[index].classList.contains('chosen')?index:-1);
});
studyObject('.postal-stage',t=>{
  if(postProgress!==t)selectEnvelope(-1);
  postProgress=t;
  postRun(t).forEach(({x,y,turn,opacity},i)=>{
  const block=postBlocks[i];
  block.setAttribute('transform','translate('+(x+32)+' '+(y+19)+') rotate('+turn+')');
  block.style.opacity=opacity;
  });
});
const duetPaths=all('.duet-stage path');
const drawDuet=createDuetWriter(duetPaths,createDuet(duetPaths.length));
follow($('.duet-trip'),$('.duet-stage'),({progress})=>{
  const u=screen.matches?progress:1;
  drawDuet(u);
  $('.duet-names').style.opacity=glide((u-.61)/.25);
});
function drawThread(el,shot,t){
  const {frame,letter}=mailFrame(shot,t);
  const [left,right,dot]=el.querySelector('svg').children;
  left.setAttribute('d',frame.before);
  right.setAttribute('d',frame.after);
  dot.setAttribute('cx',frame.loose.x);
  dot.setAttribute('cy',frame.loose.y);
  el.querySelector('.mail-seal').setAttribute('transform','translate('+letter.x+' '+letter.y+') rotate('+letter.angle+')');
}
studyObject('.thread-trip',t=>drawThread($('.thread-trip'),'first',t));
studyObject('.tied',t=>drawThread($('.tied'),'second',t));
const marginalia=all('.last-leaf li');
let printWidth, printMargins;
function sizeMargins(){
  const width=$('.last-leaf').clientWidth||innerWidth;
  if(width!==printWidth){
    printWidth=width;
    printMargins=createReturn(marginalia.length,{width});
  }
}
sizeMargins();
window.addEventListener('resize',sizeMargins);
follow($('.return-trip'),$('.last-leaf'),({progress,travel,top})=>{
  const t=screen.matches&&travel>0?progress:1;
  const frame=printMargins(t);
  frame.lines.forEach(({x,y,opacity,turn},i)=>{
    const el=marginalia[i];
    el.style.opacity=opacity;
    el.style.transform='translate('+x+'px,'+y+'px) rotate('+turn+'deg)';
    el.inert=opacity<.3;
  });
});
