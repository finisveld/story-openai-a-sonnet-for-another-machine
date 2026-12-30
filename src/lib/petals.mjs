const floretPoints=all('.bloom').map(el=>[Number(el.dataset.x),Number(el.dataset.y)]);
const petalSteps=measureSpiral(floretPoints,550,550).steps;
const cue=createTrace(floretPoints,910);
const stepBack=$('#petal-prev'),stepForward=$('#petal-next'),readAlong=$('#petal-play');
const halo=$('#petal-halo');
let petalRequest;
function drawPetal({index,x,y,playing,emphasis}){
  const {radius,turn}=petalSteps[index];
  $('#petal-radius').textContent=Math.round(radius)+' px';
  $('#petal-turn').textContent=turn===null?'—':turn.toFixed(1)+'°';
  const active=index<floretPoints.length-1;
  if(trace.valueAsNumber!==index+1) {
    trace.value=String(index+1);
    showTrace();
  }
  halo.setAttribute('cx',x);
  halo.setAttribute('cy',y);
  halo.setAttribute('opacity',active?emphasis:0);
  stepBack.disabled=index===0;
  stepForward.disabled=!active;
  readAlong.textContent=localText(playing?'暂停':active?'继续读':'逐字读',playing?'Pause':active?'Continue':'Read along');
  if(playing)petalRequest=requestAnimationFrame(()=>drawPetal(cue.sample(performance.now())));
}
function readPoint(i){
  cancelAnimationFrame(petalRequest);
  drawPetal(cue.seek(i,performance.now()));
}
function pausePetals(){
  cancelAnimationFrame(petalRequest);
  drawPetal(cue.pause(performance.now()));
}
for(const [button,delta] of [[stepBack,-1],[stepForward,1]])button.addEventListener('click',()=>{
  cancelAnimationFrame(petalRequest);
  drawPetal(cue.step(delta,performance.now()));
});
$('.botanical svg').addEventListener('click',e=>{
  const matrix=e.currentTarget.getScreenCTM();
  if (!matrix) return;
  const point=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse());
  const i=nearestLetter(floretPoints,point.x,point.y,Math.max(50,22/Math.hypot(matrix.a,matrix.b)));
  if(i>=0)readPoint(i);
});
readAlong.addEventListener('click',()=>{
  if (cue.sample(performance.now()).playing) return pausePetals();
  cancelAnimationFrame(petalRequest);
  drawPetal(cue.play(performance.now()));
});
trace.addEventListener('input',()=>readPoint(trace.valueAsNumber-1));
$('#punctuation').addEventListener('toggle',()=>{if($('#punctuation').open)readPoint(floretPoints.length-1)});
screen.addEventListener('change',pausePetals);
document.addEventListener('visibilitychange',()=>{if(document.hidden)pausePetals()});
new IntersectionObserver(entries=>{if(!entries.at(-1).isIntersecting)pausePetals()}).observe($('.botanical'));
readPoint(floretPoints.length-1);
