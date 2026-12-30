const wrapper=$('.post-wrap');
const sheetLetter=$('.mail');
const flap=$('.flap');
function unfold(u){
  const size=[wrapper.offsetWidth,wrapper.offsetHeight,wrapper.parentElement.clientHeight];
  const a=openEnvelope(u,...size);
  const seal=sealPose(u,...size);
  Object.assign($('.wax').style,{left:seal.x+'px',top:seal.y+'px',width:2*seal.r+'px',
    opacity:seal.opacity,rotate:seal.angle+'deg'});
  wrapper.style.setProperty('--pw',a.pocketWidth+'px');
  wrapper.style.setProperty('--py',a.pocketY+'px');
  wrapper.style.setProperty('--ph',a.pocketHeight+'px');
  wrapper.style.setProperty('--list',(-3+2.5*u)+'deg');
  flap.classList.toggle('lining',a.flapBehind);
  flap.style.height=a.flapHeight+'px';
  flap.style.transform='rotateX('+a.flapAngle+'deg)';
  flap.style.zIndex=a.flapBehind?'1':'4';
  for(const layer of wrapper.querySelectorAll('.pocket,.pocket-face,.flap'))layer.style.visibility=u===1?'hidden':'';
  sheetLetter.style.transform=u===1?'':'translateY('+a.paperY+'px) scale('+a.paperScale+')';
  sheetLetter.style.clipPath=u===1?'':'inset(0 0 '+a.clipBottom+'px)';
  sheetLetter.inert=u<.9;
}
linkScenes($('.post-trip'),$('.post-stage'),$('#paper-letter'),1460,unfold);
