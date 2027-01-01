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
  const pause=root.querySelector('[data-ca-wait]');
  const clock=pause.querySelector('time');
  const pips=Array.from(root.querySelectorAll('[data-ca-pip]'));
  const notes=Array.from(root.querySelectorAll('[data-ca-note]'));
  const seconds=Array.from(root.querySelectorAll('[data-ca-at]'),b=>Number(b.dataset.caAt));
  const intervals=seconds.length-1;
  const track=createDispatchTrack(seconds,seconds.map((_,i)=>i));
  const face=hand.ownerSVGElement;
  const buttons=Array.from(root.querySelectorAll('[data-ca-at]'));
  let last, position=0, pointer;
  function draw(pos,waiting=false,reveal=1){
    position=pos;
    const time=track.positionAt(pos);
    const at=waiting?-1:Math.round(pos);
    hand.setAttribute('transform','rotate('+time/10+')');
    if(waiting){
      const total=Math.floor(time);
      const digits=[Math.floor(total/3600),Math.floor(total/60)%60,total%60];
      clock.textContent=digits.map(n=>String(n).padStart(2,'0')).join(':');
    }
    root.style.setProperty('--sung',String(reveal));
    if(last===at)return;
    pause.setAttribute('aria-hidden',String(!waiting));
    notes.forEach((n,i)=>n.setAttribute('aria-hidden',String(i!==at)));
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===at)));
    pips.forEach((p,i)=>p.setAttribute('r',i===at?'9':'4'));
    last=at;
  }
  function paint(t){
    // Continue from the painting to the duet. Earlier events remain on the dial.
    const u=Math.min(1,Math.max(0,(t-.35)/.31));
    const reveal=Math.min(1,Math.max(0,(t-.76)/.13));
    draw(intervals-1+u*u*(3-2*u),u>0&&u<1,reveal*reveal*(3-2*reveal));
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
  buttons.forEach(b=>{b.disabled=false;b.addEventListener('click',select)});
  const events={pointerdown:tap,pointermove:move,pointerup:release,pointercancel:release,lostpointercapture:release};
  for(const [type,fn] of Object.entries(events))face.addEventListener(type,fn);
  return {paint,destroy(){
    buttons.forEach(b=>{b.disabled=true;b.removeEventListener('click',select)});
    for(const [type,fn] of Object.entries(events))face.removeEventListener(type,fn);
    if(pointer!=null&&face.hasPointerCapture(pointer))face.releasePointerCapture(pointer);
  }};
}
