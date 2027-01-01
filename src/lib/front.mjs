const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const unit = n => Math.min(1,Math.max(0,n));
const blend = (a,b,t) => a+(b-a)*t;
const screen = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 535px) and (min-width: 320px)');
const stack = $('.folio-stack');
let identClock=null;
const seriesPicture = $('.series-picture');
const renderIdent = painter(seriesPicture,drawStory);
const paper = $('.front');
const letter = $('.letter');
const title = $('.title-leaf');
const verso = $('.verso');
const shade = $('.cast-shadow');
const carry = $('.carry');
const region = $('#sonnet-reader');
const note = $('#citation');
if (typeof note.showModal === 'function') {
  const paragraph = $('#note-one').cloneNode(true);
  paragraph.removeAttribute('id');
  note.prepend(paragraph);
  for (const link of all('sup a[href="#note-one"]')) {
    link.setAttribute('aria-haspopup','dialog');
    link.addEventListener('click',event=>{
      if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
      event.preventDefault();
      stopDirector();
      note.showModal();
    });
  }
  note.addEventListener('click',e=>{
    const box = note.getBoundingClientRect();
    if (e.target===note && (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom)) note.close();
  });
}
const given = $('#given');
const taken = $('#taken');
const polygon = points => points.length ? 'polygon('+points.map(p=>p[0]+'px '+p[1]+'px').join(',')+')' : 'inset(100%)';

function painter(canvas,render) {
  let prior;
  const ctx=canvas.getContext('2d');
  return (w,h,t)=>{
    if(!ctx||!w||!h)return;
    const ratio=window.sonnetRasterScale||Math.min(devicePixelRatio||1,2,2160/w,1800/h);
    const key=[w,h,t,ratio].join('/');
    if(key===prior)return;
    prior=key;
    const width=Math.round(w*ratio),height=Math.round(h*ratio);
    if(canvas.width!==width||canvas.height!==height){canvas.width=width;canvas.height=height}
    ctx.setTransform(width/w,0,0,height/h,0,0);
    ctx.clearRect(0,0,w,h);
    render(ctx,w,h,t);
  };
}
function stagedRanges(nearY){
  if(!screen.matches)return [];
  const top=id=>Math.round($(id).getBoundingClientRect().top+scrollY);
  const shots=placeOpening(inEnglish,top('#sonnet-reader'),top('#report-title'),top('#ident'));
  // A single nudge through the title plays across the mark. It must
  // never land on the first, almost empty, frame of the drawing.
  const assignment=top('#textbook');
  if(nearY!=null)shots[shots.length-1]={y:assignment};
  const ranges=[shots];
  collectStageRanges(ranges,nearY);
  // Plain prose can contribute a stop above its heading. Protect all
  // 48 frames even when the assignment has no camera track of its own.
  if(nearY==null&&!ranges.some(range=>range[0].y===assignment))
    shots.push({y:assignment,holdMs:650,action:'textbook'});
  return ranges;
}

function page({width, height, top, travel}) {
  const state = reading(top,travel);
  const flip = glide(state.pageTurn);
  const p=travel ? unit(-top/travel) : 0;
  const u=unit((p-.5)*2);
  // The title and the mark use the same pinned stage. An absolute waypoint
  // keeps the title link and the assignment at their own reading positions.
  const start=Math.round(travel+height*.1),end=Math.round(travel+height);
  const showingMark=-top>=start&&-top<end;
  pinStage(region,stack,false,top<=0&&-top<end);
  stack.style.visibility=-top>=end?'hidden':'visible';
  seriesPicture.hidden=!showingMark;
  if(showingMark){
    const ms=identClock??1600*unit((-top-start)/(end-start));
    renderIdent(width,height,ms);
  }
  const print=stack.querySelector('.decades');
  const leave=glide((u-.018)/.21);
  // Only expose the prefix once the italic type has reached its baseline.
  const join=glide((u-.835)/.148);
  const imprint=glide((u-.239)/.117)*(1-glide((u-.571)/.105));
  print.style.opacity=imprint;
  print.style.setProperty('--depth',String(.86+.24*u));
  print.style.setProperty('--expose',String(glide((u-.22)/.33)));
  letter.style.setProperty('--withdraw',String(leave));
  title.style.setProperty('--arrive',String(join));
  // A small corner remains lifted on the first exposure.
  const fold = liftedLeaf(width,height,flip);
  const {nx,ny,offset} = fold;
  const midway = flip < 1;
  if (midway) {
    stack.style.setProperty('--seam',offset+'px');
    stack.style.setProperty('--angle',(90+Math.atan2(ny,nx)*180/Math.PI)+'deg');
    stack.style.setProperty('--shade',Math.min(width*.14,45+4*flip*(1-flip)*150)+'px');
    paper.style.clipPath = polygon(fold.face);
    verso.style.clipPath = polygon(fold.reverse);
    $('.bleed').style.transform = 'matrix('+[1-2*nx*nx,-2*nx*ny,-2*nx*ny,1-2*ny*ny,2*nx*offset,2*ny*offset].join(',')+')';
  }
  for (const layer of [verso,shade,paper]) layer.style.visibility=midway?'visible':'hidden';
  letter.style.opacity=1-leave;
  title.style.opacity=join;
  paper.inert = flip > .5;
  letter.inert = flip <= .5 || u > .5;
  title.inert = u <= .5 || showingMark;
  // Keep one phrase visible between two typesettings. Measure after font swaps.
  const moving = u>0 && u<1;
  given.style.visibility = taken.style.visibility = moving ? 'hidden' : '';
  carry.style.visibility = moving ? 'visible' : 'hidden';
  if (moving) {
    const from=given.getBoundingClientRect(), to=taken.getBoundingClientRect();
    const area=stack.getBoundingClientRect();
    const focus=glide((u-.035)/.21), release=glide((u-.634)/.2);
    const mix=(a,b,c)=>blend(blend(a,b,focus),c,release);
    const w=mix(from.width,Math.min(width*.74,height*.94),to.width);
    const x=mix(from.left-area.left,(width-w)/2,to.left-area.left);
    const y=mix(from.top-area.top+from.height/2,height*.5,to.top-area.top+to.height/2);
    carry.style.letterSpacing=(-.044*release)+'em';
    carry.style.opacity=1-glide((u-.215)/.075)+glide((u-.624)/.094);
    const scale=w/carry.offsetWidth;
    carry.style.transform='translate('+x+'px,'+(y-scale*carry.offsetHeight/2)+'px) scale('+scale+')';
  }
}

const sheetMotion = new Set();
function arrange() {
  for (const stop of sheetMotion) stop();
  sheetMotion.clear();
  const active = screen.matches;
  document.documentElement.classList.toggle('moving',active);
  // Static leaves can grow beyond one viewport. Only the sticky stack uses travel offsets.
  for (const [leaf,anchor] of [[letter,$('#reply')],[title,$('#report-title')]]) {
    if (active) region.append(anchor);
    else leaf.prepend(anchor);
  }
  if (!active) {
    pinStage(region,stack);
    for (const piece of [paper,letter,title,given,taken,stack,carry,stack.querySelector(".decades")]) {
      piece.inert = false;
      piece.removeAttribute('style');
    }
    $('#parcel')?.setAttribute('transform','translate(340 74)');
    return;
  }
  sheetMotion.add(follow(region,stack,page));
  sheetMotion.add(keepPlace(region,stack));
  if($('.diagram-trip')) sheetMotion.add(follow($('.diagram-trip'),$('.diagram'),({progress})=>{
    const {x,y,angle}=parcelPose(progress);
    $('#parcel').setAttribute('transform','translate('+x+' '+y+') rotate('+angle+')');
  }));
}
arrange();
screen.addEventListener('change',arrange);
document.documentElement.classList.add('enhanced');
if (location.hash) requestAnimationFrame(()=>document.getElementById(location.hash.slice(1))?.scrollIntoView({behavior:'instant'}));
