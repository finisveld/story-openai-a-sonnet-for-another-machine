// Leave a hold at each mark. The hand travels real angles in compressed time.
function install(root, selector, pose, select) {
  const controls = Array.from(root.querySelectorAll(selector));
  const click = event => render(select(controls.indexOf(event.currentTarget)));
  let last = -1;
  function render(t) {
    const index = pose(t);
    if(index === last) return;
    last = index;
    controls.forEach((node,i)=>node.setAttribute('aria-pressed',String(i===index)));
  }
  controls.forEach(button=>button.addEventListener('click',click));
  return {paint:render, destroy(){controls.forEach(button=>button.removeEventListener('click',click))}};
}

export function mountPear(root) {
  const proof=root.querySelector('.pear-proof');
  const lift=x=>{const u=Math.max(0,Math.min(1,x));return u*u*(3-2*u)};
  return install(root,'[data-pear]',t=>{
    // Print the two replacement sorts together. A reader can stop at any frame.
    proof.style.setProperty('--swap',String(lift((t-.35)/.29)));
    return t<.495?0:1;
  },index=>index);
}

export function mountCafeClock(root) {
  const hand=root.querySelector('[data-ca-hand]');
  const flower=root.querySelector('[data-ca-rosette]');
  const pips=Array.from(root.querySelectorAll('[data-ca-pip]'));
  const notes=Array.from(root.querySelectorAll('[data-ca-note]'));
  const seconds=Array.from(root.querySelectorAll('[data-ca-at]'),b=>Number(b.dataset.caAt));
  const intervals=seconds.length-1;
  const track=createDispatchTrack(seconds,seconds.map((_,i)=>i));
  const face=hand.ownerSVGElement;
  const buttons=Array.from(root.querySelectorAll('[data-ca-at]'));
  let last=-1, position=0, pointer;
  function draw(pos){
    position=pos;
    const time=track.positionAt(pos);
    const at=Math.round(pos);
    hand.setAttribute('transform','rotate('+time/10+')');
    flower.setAttribute('transform','rotate('+((time-seconds[0])/60)+')');
    if(last===at)return;
    notes.forEach((n,i)=>n.setAttribute('aria-hidden',String(i!==at)));
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===at)));
    pips.forEach((p,i)=>p.setAttribute('r',i===at?'9':'4'));
    last=at;
  }
  function paint(t){
    const cursor=Math.min(intervals, Math.max(0,t*(intervals+.65)));
    const from=Math.floor(cursor);
    const phase=Math.max(0,(cursor-from-.60)/.40);
    draw(from+phase*phase*(3-2*phase));
  }

  // The whole interval is shorter than an hour but crosses twelve on the dial.
  // Resolve a first tap against the arc itself. During drag, follow the hand.
  function positionAt(e,drag){
    const box=face.getBoundingClientRect();
    if(!box.width||!box.height)return;
    const x=2*(e.clientX-box.left)/box.width-1;
    const y=2*(e.clientY-box.top)/box.height-1;
    if(Math.hypot(x,y)<.18)return;
    const raw=Math.atan2(x,-y)*1800/Math.PI;
    const near=drag?track.positionAt(position):(seconds[0]+seconds.at(-1))/2;
    const value=raw+3600*Math.round((near-raw)/3600);
    return track.secondsAt(value);
  }
  function tap(e) {
    if(!e.isPrimary||e.button!==0||pointer!=null)return;
    const next=positionAt(e,false);
    if(next==null)return;
    pointer=e.pointerId;
    face.setPointerCapture(pointer);
    root.dispatchEvent(new Event('input'));
    draw(next);
  }
  function move(e){
    if(e.pointerId===pointer)draw(positionAt(e,true)??position);
  }
  function release(e){
    if(e.pointerId!==pointer)return;
    pointer=undefined;
    draw(Math.round(position));
  }
  const select=e=>draw(buttons.indexOf(e.currentTarget));
  buttons.forEach(b=>b.addEventListener('click',select));
  const events={pointerdown:tap,pointermove:move,pointerup:release,pointercancel:release,lostpointercapture:release};
  for(const [type,fn] of Object.entries(events))face.addEventListener(type,fn);
  return {paint,destroy(){
    buttons.forEach(b=>b.removeEventListener('click',select));
    for(const [type,fn] of Object.entries(events))face.removeEventListener(type,fn);
    if(pointer!=null&&face.hasPointerCapture(pointer))face.releasePointerCapture(pointer);
  }};
}
