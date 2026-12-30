const staves = all('.duo path');
const scores = [1,3].map(stride=>[createVoicePaths(false,stride),createVoicePaths(true,stride)]);
let lastGeometry;
const plate=$('.voice-plate');
const voicePins=all('.voice-guide');
function conduct(u,tail=0){
  const reveal=screen.matches ? glide((u-.88)/.12) : 0;
  plate.style.setProperty('--follow',String(reveal));
  if(reveal>0){
    const heads=voiceGuides(.04+.92*tail);
    plate.style.setProperty('--mark',(100*heads[0].x/980)+'%');
    heads.forEach(({x,y},i)=>{
      const line=voicePins[i].firstElementChild;
      const bead=voicePins[i].lastElementChild;
      line.setAttribute('x1',x);
      line.setAttribute('x2',x);
      line.setAttribute('y2',y);
      bead.setAttribute('cx',x);
      bead.setAttribute('cy',y);
    });
  }
  const paths = scores[Number(innerWidth<=720)][Number($('.score').classList.contains('paired'))](u);
  if(lastGeometry===paths) return;
  lastGeometry = paths;
  staves.forEach((el,i)=>{
    el.setAttribute('d',paths[i]);
    el.setAttribute('stroke-width',String(blend(1.8,.9,u)));
  });
  $('.song-stage').style.setProperty('--one',String(1-glide(u/.4)));
  $('.song-stage').style.setProperty('--two',String(glide((u-.42)/.58)));
}
linkScenes($('.song-trip'),$('.song-stage'),$('#counterpoint'),1350,conduct);
for (const option of all('[data-slots]')) option.addEventListener('click',()=>refresh());

const beads=all('.orbit-art circle');
const links=beads.map(node=>node.dataset.links.split(',').map(Number));
let selectedGuest=-1;
const guestTitle=$('#guest-name');
const rollCall=createRollCall(beads.length,beads.findIndex(node=>node.dataset.guest==='Clothes'));
function focusGuest(i,glow=[]){
  selectedGuest=i;
  const name=beads[i]?.dataset.guest||'';
  const en=document.documentElement.lang==='en';
  const orbit=$('.orbit-count');
  orbit.classList.toggle('named',i>=0);
  guestTitle.textContent=name;
  guestTitle.style.setProperty('--name-size',Math.min(19,117/Math.max(1,name.length))+'cqw');
  guestTitle.setAttribute('aria-label',name+(en?' · Next guest':' · 下一位'));
  $('.orbit-count em').textContent=i<0?'71':String(links[i].length);
  $('.orbit-count span').textContent=i<0?(en?'pairs with rings':'对留下了戒指记录'):(en?'partners with rings':'位来客与之有戒指记录');
  beads.forEach((bead,j)=>{
    bead.classList.toggle('chosen',j===i);
    bead.classList.toggle('unpaired',i>=0&&i!==j&&!links[i].includes(j));
    bead.style.setProperty('--trail',String(glow[j]||0));
  });
}
function readRoll(t){
  const {index,glow,phase}=rollCall(t);
  showOrbit(1);
  focusGuest(index,glow);
  guestTitle.style.transform='translateY('+((1-phase)**3*5)+'px)';
}
const rippleFrame=createRipple(beads.length);
const wakes=all('.orbit-art ellipse');
function showOrbit(u){
  const {beads:points,rings}=rippleFrame(u);
  $('.orbit-art svg').toggleAttribute('data-still',u===1);
  points.forEach(({x,y,r,opacity},i)=>{
    const bead=beads[i];
    bead.setAttribute('cx',x);
    bead.setAttribute('cy',y);
    bead.setAttribute('r',r);
    bead.style.opacity=opacity;
  });
  rings.forEach(({rx,ry,opacity},i)=>{
    wakes[i].setAttribute('rx',rx);
    wakes[i].setAttribute('ry',ry);
    wakes[i].setAttribute('opacity',opacity);
  });
  $('.orbit-art').style.setProperty('--lit',String(glide((u-.6)/.4)));
}
follow($('.orbit-art'),$('.orbit-art'),({top,height})=>{
  const u=screen.matches && selectedGuest<0 ? unit((innerHeight-top)/Math.min(innerHeight*.7,height*.95)) : 1;
  showOrbit(u);
  const departure=screen.matches?glide((-top-height*.34)/(height*.55)):0;
  $('.ring-stage').style.setProperty('--departure',String(1-departure));
});
$('.orbit-art svg').addEventListener('click',e=>{
  const svg=e.currentTarget;
  if (!svg.hasAttribute('data-still')) return;
  const i=hitBead(rippleFrame(1),svg.getBoundingClientRect(),e.clientX,e.clientY);
  if (i<0) return;
  focusGuest(selectedGuest===i?-1:i);
});
function stepBy(direction){
  showOrbit(1);
  focusGuest(stepGuest(beads.length,selectedGuest,direction));
}
$('#prev-guest').addEventListener('click',()=>stepBy(-1));
$('#next-guest').addEventListener('click',()=>stepBy(1));
guestTitle.addEventListener('click',()=>stepBy(1));
$('#guest-all').addEventListener('click',()=>focusGuest(-1));
$('.orbit-art').addEventListener('keydown',e=>{
  if(['ArrowLeft','ArrowRight'].includes(e.key)){
    e.preventDefault();
    stepBy(e.key==='ArrowLeft'?-1:1);
  }
});
focusGuest(-1);
