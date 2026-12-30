const $ = selector => document.querySelector(selector);
const all = selector => [...document.querySelectorAll(selector)];
const unit = n => Math.min(1,Math.max(0,n));
const blend = (a,b,t) => a+(b-a)*t;
const screen = matchMedia('(prefers-reduced-motion: no-preference) and (min-height: 535px) and (min-width: 320px)');
const stack = $('.folio-stack');
const paper = $('.front');
const letter = $('.letter');
const title = $('.title-leaf');
const verso = $('.verso');
const shade = $('.cast-shadow');
const carry = $('.carry');
const region = $('#sonnet-reader');
const note = $('#citation');
const markLink = $('sup a[href="#note-one"]');
if (typeof note.showModal === 'function') {
  const paragraph = $('#note-one').cloneNode(true);
  paragraph.removeAttribute('id');
  note.prepend(paragraph);
  markLink.setAttribute('aria-haspopup','dialog');
  markLink.addEventListener('click',event=>{
    if (event.ctrlKey || event.shiftKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    note.showModal();
  });
  note.addEventListener('click',e=>{
    const box = note.getBoundingClientRect();
    if (e.target===note && (e.clientX<box.left || e.clientX>box.right || e.clientY<box.top || e.clientY>box.bottom)) note.close();
  });
}
const given = $('#given');
const taken = $('#taken');
const polygon = points => points.length ? 'polygon('+points.map(p=>p[0]+'px '+p[1]+'px').join(',')+')' : 'inset(100%)';

function page({width, height, top, travel}) {
  const state = reading(top,travel);
  const flip = glide(state.pageTurn);
  const u = glide(state.titleTurn);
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
  const fadeOut = unit(1-u*2.25);
  const fadeIn = unit((u-.48)/.52);
  letter.style.opacity = fadeOut;
  title.style.opacity = fadeIn;
  paper.inert = flip > .5;
  letter.inert = flip <= .5 || u > .5;
  title.inert = u <= .5;
  // Keep one phrase visible between two typesettings. Measure after font swaps.
  const moving = u>0 && u<1;
  given.style.visibility = taken.style.visibility = moving ? 'hidden' : '';
  carry.hidden = !moving;
  carry.style.visibility = moving ? 'visible' : 'hidden';
  if (moving) {
    const from = given.getBoundingClientRect(), to = taken.getBoundingClientRect();
    const area = stack.getBoundingClientRect();
    const w = blend(from.width,to.width,u);
    const h = blend(from.height,to.height,u);
    const x = blend(from.left,to.left,u)-area.left;
    const cy = blend(from.top+from.height/2,to.top+to.height/2,u)-area.top;
    carry.style.letterSpacing = (-.044*u)+'em';
    carry.style.transform = 'translate('+x+'px,'+(cy-h*.45)+'px) scale('+(w/carry.offsetWidth)+','+(h/45)+')';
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
    for (const piece of [paper,letter,title,given,taken]) {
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
