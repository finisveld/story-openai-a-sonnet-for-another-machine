// The outgoing object determines the edge of the next exposure. The terms
// describe the item the viewer was following immediately before the cut.
export function joinFor(outgoing,incoming,reverse=false) {
  const names=[outgoing,incoming];
  const any=pattern=>names.some(name=>pattern.test(name||''));
  if(any(/passage|crossing/))return 'scroll';
  if(any(/petal|pear|calling|porcelain|dew|glass|lotus|ringread|bloom|turns|watercolour|cafe/))return 'lens';
  if(any(/water|boat|ferry|lake|swans|swan|rendezvous|cranes|moon|postage/))return 'tide';
  if(any(/stitch|weave|thread|loom|paired|echo|cord|sleeves/))return 'silk';
  if(any(/strings|rope|praise|signal|meridian|listen|horn|duet|sound/))return 'echo';
  if(any(/window|address|rooms|wait|message|gloss|coins|school/))return 'door';
  return reverse?'leaf-back':'leaf';
}
export function joinMask(kind,t,portrait) {
  if(t<=0)return 'none';
  if(t>=1)return 'linear-gradient(transparent,transparent)';
  const ramp=(a,edge,soft)=>'linear-gradient('+a+'deg,#000 '+edge+'%,transparent '+(edge+soft)+'%)';
  const ring=(cx,cy,t,f)=>{
    const r=100-(100+f)*t;
    return 'radial-gradient(ellipse farthest-corner at '+cx+'% '+cy+'%,#000 '+r+'%,transparent '+(r+f)+'%)';
  };
  switch(kind){
    case 'lens':return ring(portrait?50:68,portrait?68:46,t,38);
    case 'echo':return ring(portrait?50:70,portrait?70:53,t,76);
    case 'tide':return ramp(177+Math.sin(t*Math.PI)*5,100-149*t,49);
    case 'scroll':return ramp(portrait?180:90,100-167*t,67);
    case 'silk':return ramp(portrait?156:121,100-138*t,38);
    case 'door':return ramp(portrait?181:270,100-119*t,19);
    default:return ramp(portrait?174:kind==='leaf-back'?258:100,100-134*t,34);
  }
}
