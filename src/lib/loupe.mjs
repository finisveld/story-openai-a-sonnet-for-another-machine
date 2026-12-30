// Source pixels stay untouched. Reader zoom and gestures live only in this layer.
const loupe=$('#loupe');
const enlargement=$('#enlargement');
let plateView, viewRect, lastPlateSize, plateGesture;
const plateTouches=new Map();
// When a finger joins or leaves, begin the next gesture at the visible crop.
function anchorPlate(){
  const [a,b]=plateTouches.values();
  plateGesture=a?{rect:viewRect,a,b}:null;
}
function paintPlate(rect){
  viewRect=rect;
  Object.assign(enlargement.style,{width:rect.width+'px',height:rect.height+'px',transform:'translate('+rect.x+'px,'+rect.y+'px)'});
}
function fitPlate(){
  if(!loupe.open)return;
  plateView=createPlateView(Number(enlargement.getAttribute("width"))/Number(enlargement.getAttribute("height")),1,loupe.clientWidth,loupe.clientHeight);
  paintPlate(viewRect && lastPlateSize ? plateView.reframe(viewRect,...lastPlateSize) : plateView.fit);
  lastPlateSize=[loupe.clientWidth,loupe.clientHeight];
  anchorPlate();
}
for(const link of all('.original a:has(img)')){
  link.addEventListener('click',e=>{
    if(e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    e.preventDefault();
    stopDirector();
    const img=link.querySelector('img');
    enlargement.src=img.src;
    enlargement.alt=img.alt;
    enlargement.style.cssText='';
    enlargement.width=Number(img.getAttribute('width'));
    enlargement.height=Number(img.getAttribute('height'));
    lastPlateSize=null;
    loupe.showModal();
    fitPlate();
  });
}
function zoomPlate(scale,x=innerWidth/2,y=innerHeight/2){
  paintPlate(plateView.zoom(viewRect,scale,x,y));
  anchorPlate();
}
$('#plus').addEventListener('click',()=>zoomPlate(viewRect.scale*1.6));
$('#minus').addEventListener('click',()=>zoomPlate(viewRect.scale/1.6));
loupe.addEventListener('wheel',e=>{
  e.preventDefault();
  zoomPlate(viewRect.scale*Math.exp(-e.deltaY*.002),e.clientX,e.clientY);
},{passive:false});
loupe.addEventListener('dblclick',e=>{
  if(!e.target.closest('button'))zoomPlate(viewRect.scale>1?1:2.5,e.clientX,e.clientY);
});
function platePoint(e){return {x:e.clientX,y:e.clientY}}
loupe.addEventListener('pointerdown',e=>{
  if(e.target.closest('button') || e.button!==0 || plateTouches.size>=2)return;
  if(plateTouches.size && (e.pointerType!=='touch'||e.isPrimary))return;
  loupe.setPointerCapture(e.pointerId);
  plateTouches.set(e.pointerId,platePoint(e));
  anchorPlate();
});
loupe.addEventListener('pointermove',e=>{
  if(!plateTouches.has(e.pointerId))return;
  plateTouches.set(e.pointerId,platePoint(e));
  const [a,b]=plateTouches.values();
  const start=plateGesture;
  if(!b){
    paintPlate(plateView.pan(start.rect,a.x-start.a.x,a.y-start.a.y));
    return;
  }
  const rect=plateView.pinch(start.rect,start.a,start.b,a,b);
  if(rect!==start.rect)paintPlate(rect);
  else if(start.a.x===start.b.x&&start.a.y===start.b.y)anchorPlate();
});
for(const type of ['pointerup','pointercancel','lostpointercapture']){
  loupe.addEventListener(type,e=>{
    if(plateTouches.delete(e.pointerId))anchorPlate();
  });
}
loupe.addEventListener('close',()=>{
  plateTouches.clear();
  anchorPlate();
  enlargement.removeAttribute('src');
});
loupe.addEventListener('keydown',e=>{
  const delta={ArrowLeft:[80,0],ArrowRight:[-80,0],ArrowUp:[0,80],ArrowDown:[0,-80]}[e.key];
  if(delta){e.preventDefault();paintPlate(plateView.pan(viewRect,...delta));anchorPlate()}
});
window.addEventListener('resize',fitPlate);
