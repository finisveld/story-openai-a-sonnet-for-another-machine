// Finisveld Story. Shared by the hosted and self-contained readers.
// Source of record: story/principle/runtime/shot-settle.mjs.
// Run node runtime/sync.mjs in the series guide to update independent editions.
// CSS pixels. Ignore small corrections anywhere, and don't animate the last
// few pixels of a beat. A rounded scroll readback may straddle its start.
const MIN_GESTURE = 12;
const NEAR_STOP = 8;
const POSITION_SLOP = 1;

// A single wheel notch can arrive as one sample with zero elapsed time.
// Only use burst speed to detect a fling beyond that distance.
const WHEEL_NOTCH = 120;
const MAX_SPEED = 1.5; // CSS px/ms

/**
 * Call once per manual burst with native positions from the same layout.
 * Direction is net displacement; split a burst at a reversal if the last
 * stroke should win. Never feed animation frames back as manual gestures.
 */
export function settleShot(input) {
  if (!input || typeof input !== 'object') return null;
  const { stops, origin, y, elapsed, viewport } = input;
  if (!Array.isArray(stops) || stops.length < 2 ||
      ![origin, y, elapsed, viewport].every(Number.isFinite) ||
      elapsed < 0 || viewport <= 0) return null;

  const travel = Math.abs(y - origin);
  // Leave moves over half a screen to native scrolling, even slow ones.
  if (travel < MIN_GESTURE || travel > viewport / 2 ||
      (travel > WHEEL_NOTCH && travel > elapsed * MAX_SPEED)) return null;

  // Validate the entire list. Snap only the origin used for beat membership,
  // to the nearest stop within a pixel, never the actual animation endpoints.
  let start = origin;
  let error = POSITION_SLOP;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    if (!Number.isFinite(stop) || (i > 0 && stop <= stops[i - 1])) return null;
    if (Math.abs(y - stop) <= NEAR_STOP) return null;
    const gap = Math.abs(origin - stop);
    if (gap <= error) {
      start = stop;
      error = gap;
    }
  }

  // Both native samples must belong to this shot. The beat containing y
  // must also contain the start, otherwise we'd coast across another beat.
  if (origin < stops[0] || origin > stops[stops.length - 1]) return null;
  const right = stops.findIndex(stop => stop > y);
  if (right <= 0) return null;
  const low = stops[right - 1];
  const high = stops[right];
  if (start < low || start > high) return null;

  const to = y > origin ? high : low;
  // Scale by remaining screens, not by the size or speed of the gesture.
  const screens = Math.min(1, Math.abs(to - y) / viewport);
  const duration = Math.round(500 + 650 * screens);
  return { from: y, to, duration };
}

/** Cubic smoothstep has slope 6t(1-t), zero at both ends. Keep subpixels. */
export function settlePosition(move, elapsedMs) {
  if (!move) return null;
  const { from, to, duration } = move;
  if (![from, to, duration, elapsedMs].every(Number.isFinite) || duration <= 0) return null;
  if (elapsedMs <= 0) return from;
  if (elapsedMs >= duration) return to;
  const t = elapsedMs / duration;
  const eased = t * t * (3 - 2 * t);
  return from * (1 - eased) + to * eased;
}

const QUIET_MS = 130;
const MAX_COAST_MS = 500; // Allow a 400ms touch tail, but never renew permission from scroll.
const MAX_BURST_MS = 1000; // Sustained input, including trackpad inertia sent as wheel events.

/**
 * One instance per reader. push({ type, now, y, ... }) takes monotonic ms and
 * the current native scroll position, even if native scrolling ran first.
 *   wheel: deltaY (sign only, positive scrolls down), optional previousY
 *     (last native scroll sample before the wheel, not y minus deltaY).
 *     Seed it on mount, refresh on every scroll, omit if uncertain.
 *   touchstart / touchmove: clientY of the same single finger
 *   touchend / scroll: no extra fields
 *   pointercancel / touchcancel / resize / jump / other interruptions: reset
 *
 * On true, (re)schedule the host's 130ms trailing call to take(now). On false
 * leave the timer alone. take returns null or a single { origin, y, elapsed }
 * for settleShot({ ...sample, stops, viewport }). Never take while touching.
 * Call reset() before scripted scrolling, layout changes or losing input.
 * Rebase previousY afterwards: scroll alone cannot identify a scripted move.
 */
export function createGestureBurst() {
  let state = null;
  let observedY; // Can veto a stale hint, never authorize movement on its own.

  function reset() {
    state = null;
    observedY = undefined;
    return false;
  }

  function begin(phase, { y, now, clientY }, direction, origin = y) {
    state = {
      phase, direction, clientY, origin, y, extreme: y,
      start: now, input: now, moved: now,
    };
    return phase === 'wheel';
  }

  const lastActivity = () => Math.max(state.input, state.moved);

  function push(event) {
    const { type, now, y, previousY, deltaY, clientY } = event ?? {};
    if (!Number.isFinite(now) || !Number.isFinite(y) ||
        (state && now < lastActivity())) return reset();

    const before = observedY;
    observedY = y;
    // Expire even when a delayed host callback hasn't consumed the old burst.
    if (state && state.phase !== 'touch' &&
        (now - lastActivity() >= QUIET_MS || now - state.input > MAX_COAST_MS)) state = null;

    if (type === 'wheel') {
      if (!Number.isFinite(deltaY) || deltaY === 0) return reset();
      const direction = Math.sign(deltaY);
      if (state?.phase !== 'wheel' || direction !== state.direction) {
        // Chrome can apply a notch before dispatch. Recover only a plausible
        // first step in this direction; y remains the observed endpoint, so
        // a duplicate scroll cannot count it again or extend the dwell.
        const matches = Number.isFinite(previousY) && (before === undefined || before === previousY);
        const step = matches ? (y - previousY) * direction : 0;
        const origin = step > 0 && step <= WHEEL_NOTCH ? previousY : y;
        return begin('wheel', event, direction, origin);
      }
    } else if (type === 'touchstart' || type === 'touchmove') {
      if (!Number.isFinite(clientY)) return reset();
      if (type === 'touchstart') return begin('touch', event, 0);
      if (state?.phase !== 'touch') return reset();
      const direction = Math.sign(state.clientY - clientY);
      if (direction && state.direction && direction !== state.direction) {
        return begin('touch', event, direction);
      }
      if (direction) state.direction = direction;
      state.clientY = clientY;
    } else if (type === 'touchend' && state?.phase === 'touch' && state.direction) {
      state.phase = 'coast';
    } else if (type === 'scroll') {
      if (!state || y === state.y) return false;
    } else {
      return reset();
    }

    if (type !== 'scroll') state.input = now;
    // Only explicit input can reverse. Compare with the furthest position so
    // a series of rounded one-pixel steps cannot hide a passive reversal.
    const advance = (y - state.extreme) * state.direction;
    if (advance < -POSITION_SLOP) return reset();
    if (advance > 0) state.extreme = y;
    if (y !== state.y) {
      state.y = y;
      state.moved = now;
    }
    return state.phase !== 'touch';
  }

  function take(now) {
    if (!state || state.phase === 'touch' || !Number.isFinite(now)) return null;
    const last = lastActivity();
    if (now - last < QUIET_MS) return null;
    const { origin, y, direction, start, moved } = state;
    state = null; // Consume intent, but remember the last native position.
    if (now - last > MAX_COAST_MS || last - start > MAX_BURST_MS ||
        (y - origin) * direction <= 0) return null;
    return { origin, y, elapsed: moved - start }; // Exclude quiet time and stationary holds.
  }

  return { push, take, reset };
}

// A native scroll can be composited before the next animation frame. Cover
// the neighbouring branch (including a chapter's paper) while only one
// stage is ready. Open it in the same paint as the second pin and its mask.
// This works in either direction, including transparent mathematical pages.
const pins=new WeakMap();
const exits=new WeakMap(),entries=new WeakMap();
const covers=new WeakMap();
function cover(element,on){
  const count=(covers.get(element)||0)+(on?1:-1);
  if(count)covers.set(element,count);
  else covers.delete(element);
  element.toggleAttribute('data-camera-covered',count>0);
}

function branch(root,other){
  let node=root;
  while(node.parentElement&&!node.parentElement.contains(other))node=node.parentElement;
  return node;
}

function exposePair(pair){
  if(!pair)return;
  const tail=pins.get(pair.from),head=pins.get(pair.to);
  const outgoing=tail==='tail'||tail==='both';
  const incoming=head==='head'||head==='both';
  const hidden=outgoing===incoming?null:outgoing?pair.right:pair.left;
  if(pair.hidden===hidden)return;
  if(pair.hidden)cover(pair.hidden,false);
  if(hidden)cover(hidden,true);
  pair.hidden=hidden;
}

// Register only measured optical joins. Ordinary scrolling gaps and long
// articles are never obscured. Rebuilding a layout releases the old graph.
export function connectStages(links){
  const pairs=[];
  for(const [from,to] of links){
    if(!from||!to||from.contains(to)||to.contains(from))continue;
    const pair={from,to,left:branch(from,to),right:branch(to,from),hidden:null};
    pairs.push(pair);
    exits.set(from,pair);
    entries.set(to,pair);
    from.setAttribute('data-camera-exit','');
    to.setAttribute('data-camera-entry','');
    exposePair(pair);
  }
  return ()=>{
    for(const {from,to,hidden} of pairs){
      if(hidden)cover(hidden,false);
      exits.delete(from);
      entries.delete(to);
      from.removeAttribute('data-camera-exit');
      to.removeAttribute('data-camera-entry');
    }
    pairs.length=0;
  };
}

// Enlarge the containing range of the *native* sticky box for the duration
// of an overlap. The section retains its original size and anchor. The
// compositor can now keep both planes registered between script frames.
let installed=false;
export function pinStage(section,stage,before=false,after=false){
  const request=before?(after?'both':'head'):after?'tail':null;
  if(request===(pins.get(section)??null))return;
  if(!installed){
    const style=document.createElement('style');
    style.dataset.storyCamera='';
    style.textContent=`
      @media screen and (prefers-reduced-motion:no-preference){
        [data-camera-covered]{opacity:0!important;pointer-events:none!important;transition:none!important}
        [data-camera-track]{display:flow-root!important;overflow:visible!important;overflow-anchor:none}
        [data-camera-track]>[data-camera-pin]{position:sticky;top:0}
        [data-camera-track]>:is([data-camera-pin="head"],[data-camera-pin="both"]){margin-block-start:-200svh!important}
        [data-camera-track]>:is([data-camera-pin="tail"],[data-camera-pin="both"]){margin-block-end:-200svh!important}
      }`;
    document.head.append(style);
    installed=true;
  }
  if(request){
    pins.set(section,request);
    section.setAttribute('data-camera-track','');
    stage.setAttribute('data-camera-pin',request);
  }else{
    pins.delete(section);
    section.removeAttribute('data-camera-track');
    stage.removeAttribute('data-camera-pin');
  }
  exposePair(exits.get(section));
  exposePair(entries.get(section));
}

// A single, bounded exposure of the latest native wheel position. Never
// accumulate destinations. Touch, a scrollbar drag and navigation are exact.
export function cameraPath(initial){
  let target=initial,from=initial,began=0,duration=0;
  function at(now){
    if(!duration)return target;
    if(now<=began)return from;
    const t=Math.max(0,Math.min(1,(now-began)/duration));
    return target+(from-target)*(1-t)**3;
  }
  function jump(y){from=target=y;duration=0}
  function move(y,now,viewport){
    if(y===target)return;
    const here=at(now),step=y-target,distance=Math.abs(y-here);
    const reach=Math.min(185,viewport*.27);
    // Only an individual large seek cuts. Several normal notches in a single
    // exposure shorten the chase instead of snapping to the accumulated gap.
    if(!distance||Math.abs(step)>reach)return jump(y);
    // A light reverse notch can still leave the native offset ahead of the
    // displayed pose. Give the next sample one frame to cross that pose.
    const reversing=(y-here)*step<0;
    from=here;target=y;began=now+(reversing?18:0);
    duration=Math.max(32,Math.min(118,54+Math.abs(step)*.68,118*reach/distance));
  }
  return {at,move,jump,active:now=>duration>0&&now<began+duration};
}

const INTENT_GAP=370;
const RELEASE=314;
export function singleNudge({origin,y,elapsed},viewport){
  const distance=Math.abs(y-origin);
  return elapsed<=240&&distance>=44&&distance<=Math.min(120,viewport*.24);
}

// Keep passive native input, including momentum and browser shortcuts.
// The episode chooses *where* a deliberate nudge from a rest should land.
// Only this controller may complete it. Ordinary wheel trains never write y.
export function createStoryCamera({enabled,landing,repaint,exclude='',cancelLocal=()=>{}}){
  const path=cameraPath(scrollY);
  const input=createGestureBurst();
  let y=scrollY,lastInput=-Infinity,eligible=false,touching=false;
  let delay=0,travel=0,painting=0,rolling=false;
  const now=()=>performance.now();
  const busy=()=>!enabled()||document.hidden;
  const allowed=e=>!busy()&&!e.ctrlKey&&!e.metaKey&&
    !e.target?.closest?.('button,a[href]:focus-visible,input,textarea,select,dialog,[role=slider]'+(exclude?','+exclude:''));
  function stopFlight(){
    clearTimeout(delay);cancelAnimationFrame(travel);
    delay=travel=0;
  }
  function reset(){
    stopFlight();
    const pending=!!painting;
    cancelAnimationFrame(painting);painting=0;
    input.reset();eligible=touching=rolling=false;
    lastInput=-Infinity;
    path.jump(y=scrollY);
    cancelLocal();
    if(pending&&!busy())repaint();
  }
  function holdOff(){
    reset();
    lastInput=now();
  }
  function tick(){
    painting=0;
    if(!enabled()){path.jump(scrollY);return}
    repaint();
    if(path.active(now()))painting=requestAnimationFrame(tick);
  }
  function position(){
    if(!rolling||busy())return scrollY;
    return path.at(now());
  }
  function end(){
    delay=0;
    const sample=input.take(now());
    if(!eligible||busy()||!sample||Math.abs(sample.y-scrollY)>1||!singleNudge(sample,innerHeight))return;
    eligible=false;
    const move=landing(sample);
    if(!move||!Number.isFinite(move.to)||!(move.duration>0)||
      (move.to-scrollY)*(sample.y-sample.origin)<=0)return;
    rolling=false;
    const start=now();
    let pos=scrollY;
    function draw(time){
      if(busy()||Math.abs(scrollY-pos)>1){holdOff();return}
      const elapsed=time-start;
      scrollTo({top:settlePosition(move,elapsed),behavior:'instant'});
      pos=scrollY;
      travel=elapsed<move.duration?requestAnimationFrame(draw):0;
    }
    travel=requestAnimationFrame(draw);
  }
  function push(e,t){
    const changed=input.push({type:e.type,now:t,y:scrollY,previousY:y,
      deltaY:e.deltaY,clientY:e.touches?.[0]?.clientY});
    if(eligible&&changed){
      clearTimeout(delay);
      delay=setTimeout(end,RELEASE);
    }
  }
  function gesture(e){
    const t=now(),interrupting=!!travel;
    stopFlight();cancelLocal();
    if(!allowed(e)||e.touches?.length>1||
      (e.type==='wheel'&&(!e.deltaY||Math.abs(e.deltaX)>Math.abs(e.deltaY)))){
      holdOff();return;
    }
    if(e.type==='wheel'||e.type==='touchstart'){
      eligible=!interrupting&&t-lastInput>INTENT_GAP;
      // The last scroll event may belong to a completed automatic move.
      // Rebase on the actual native offset at every new attempt.
      input.reset();
      rolling=e.type==='wheel';
      touching=!rolling;
    }
    lastInput=t;
    if(e.type==='touchend')touching=false;
    if(eligible)push(e,t);
    // Passive input can see the new compositor offset before the scroll event.
    if(rolling&&scrollY!==y&&!busy())path.move(scrollY,t,innerHeight);
  }
  function scroll(e){
    const t=now();
    if(eligible&&!travel&&!busy())push(e,t);
    if(rolling&&!travel&&t-lastInput<152&&!busy()){
      path.move(scrollY,t,innerHeight);
      if(!painting)painting=requestAnimationFrame(tick);
    }else{
      if(!touching)rolling=false;
      path.jump(scrollY);
    }
    y=scrollY;
  }
  for(const type of ['wheel','touchstart','touchmove','touchend'])
    window.addEventListener(type,gesture,{capture:true,passive:true});
  for(const type of ['pointerdown','touchcancel','keydown','hashchange','popstate','resize','pagehide','click'])
    window.addEventListener(type,reset,{capture:true,passive:true});
  window.addEventListener('scroll',scroll,{passive:true});
  window.addEventListener('blur',reset);
  document.addEventListener('visibilitychange',reset);
  return {position,reset,holdOff};
}
