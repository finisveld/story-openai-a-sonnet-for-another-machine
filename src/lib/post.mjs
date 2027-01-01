const wrapper=$('.post-wrap');
const sheetLetter=$('.mail');
const flap=$('.flap');
const letterLink=sheetLetter.querySelector('a');
const pocketStage=wrapper.parentElement;
const shorePanel=pocketStage.querySelector('.shore-panel');
const windowLight=shorePanel.querySelector('.far-light');
const pageLines=Array.from(sheetLetter.querySelectorAll('.mail-line,.address-ink'));
function unfold(u,tail=0){
  const size=[wrapper.offsetWidth,wrapper.offsetHeight,pocketStage.clientHeight];
  const a=openEnvelope(u,...size);
  const seal=sealPose(u,...size);
  // Read layout coordinates before transforming the same physical page.
  const focus=letterCamera(screen.matches&&u===1?tail:0,{
    width:pocketStage.clientWidth,height:size[2],sheetWidth:size[0],sheetHeight:size[1],
    dx:letterLink.offsetLeft+(letterLink.offsetWidth-size[0])/2,
    dy:letterLink.offsetTop+(letterLink.offsetHeight-size[1])/2,
    addressWidth:letterLink.offsetWidth,
    lampX:windowLight.offsetLeft-shorePanel.offsetWidth/2,
    lampY:windowLight.offsetTop-shorePanel.offsetHeight/2+shorePanel.offsetTop-size[2]/2
  });
  const beam=focus.read*pageLines.length;
  for(const [i,line] of pageLines.entries()){
    const weight=glide((beam-i+.95)/.95);
    line.style.setProperty('--read',1-.54*(1-weight)*glide(beam/.62));
  }
  Object.assign($('.wax').style,{left:seal.x+'px',top:seal.y+'px',width:2*seal.r+'px',
    opacity:seal.opacity,rotate:seal.angle+'deg'});
  wrapper.style.setProperty('--pw',a.pocketWidth+'px');
  wrapper.style.setProperty('--py',a.pocketY+'px');
  wrapper.style.setProperty('--ph',a.pocketHeight+'px');
  wrapper.style.setProperty('--list',(-3+3*u)+'deg');
  wrapper.style.transform='translate('+focus.x+'px,'+focus.y+'px) scale('+focus.scale+')';
  pocketStage.style.setProperty('--ink-show',focus.ink);
  pocketStage.style.setProperty('--paper-show',focus.paper);
  pocketStage.style.setProperty('--far-glow',focus.flame);
  pocketStage.style.setProperty('--ink-copper',focus.copper);
  pocketStage.style.setProperty('--address-show',focus.address);
  flap.classList.toggle('lining',a.flapBehind);
  flap.style.height=a.flapHeight+'px';
  flap.style.transform='rotateX('+a.flapAngle+'deg)';
  flap.style.zIndex=a.flapBehind?'1':'4';
  for(const layer of wrapper.querySelectorAll('.pocket,.pocket-face,.flap'))layer.style.visibility=u===1?'hidden':'';
  sheetLetter.style.transform=u===1?'':'translateY('+a.paperY+'px) scale('+a.paperScale+')';
  sheetLetter.style.clipPath=u===1?'':'inset(0 0 '+a.clipBottom+'px)';
  sheetLetter.inert=u<.9||focus.address<.25;
}
linkScenes($('.post-trip'),pocketStage,$('#paper-letter'),1460,unfold);

const postSection=$('#postal-run');
const riverStage=$('.letter-crossing');
const postalDiagram=$('.postal-runway');
const postalLines=Array.from(postSection.querySelectorAll('[data-post-line]'));
const isBriefPost=Boolean(postSection.querySelector('.post-count'));
follow(postSection,riverStage,({top,height,travel,progress})=>{
  const active=screen.matches&&travel>0;
  const shot=riverCamera(active?progress:1,isBriefPost);
  // The two sticky fields overlap by exactly one screen. They share the
  // right window, so a reversed crossing can always pick up the same light.
  const arrival=active?glide(1-Math.max(0,top)/(.095*height)):1;
  riverStage.style.setProperty('--arrival',arrival);
  riverStage.style.setProperty('--match-y',active&&arrival>0?-Math.max(0,top)+'px':'0px');
  riverStage.style.setProperty('--home-glow',shot.sourceLight);
  riverStage.style.setProperty('--far-glow',shot.farLight);
  riverStage.style.setProperty('--present',shot.original);
  riverStage.style.setProperty('--arrival-copy',shot.duplicate);
  riverStage.style.setProperty('--fly',shot.flight);
  riverStage.style.setProperty('--curve',shot.arc);
  riverStage.style.setProperty('--river-drift',shot.drift);
  riverStage.style.setProperty('--diagram',shot.map);
  for(const line of postalLines){
    line.style.setProperty('--reveal',shot[line.dataset.postLine]);
  }
  postalDiagram.inert=active&&shot.map<.35;
  sendCopies(shot.parcels);
});

// An offscreen scene can be skipped by follow until the next intersection.
// Release the hidden interaction state immediately for static reading.
screen.addEventListener('change',event=>{
  if(event.matches)return;
  unfold(1);
  postalDiagram.inert=false;
  sendCopies(1);
});
