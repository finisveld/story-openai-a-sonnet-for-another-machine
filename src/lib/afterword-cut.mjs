// Ch. IX. Reuse the watercolour and the measured positions. No running clock:
// a single scroll position always reconstructs the same drawing.
{
  const ease = (x,a,b) => {
    const u = Math.max(0, Math.min(1,(x-a)/(b-a)));
    return u*u*(3-2*u);
  };
  const rad = deg => Math.PI*deg/180;
  const polar = deg => [550 + 200*Math.cos(rad(deg)),550 + 200*Math.sin(rad(deg))].join(' ');
  for(const root of all('.aw-trip')) {
    const one = sel => root.querySelector(sel);
    const many = sel => Array.from(root.querySelectorAll(sel));
    const stage = one('.aw-surface'), beats = many('[data-aw-beat]'), buttons = many('[data-aw-pick]');
    const points = many('[data-aw-pos]'), strips = many('[data-aw-strip]'), words = many('[data-aw-word]');
    const before = one('[data-aw-prev]'), after = one('[data-aw-next]'), arc = one('[data-aw-arc]');
    const ring = one('[data-aw-circle]');
    let active = -1, lastStep = -1, selectedY, detach;
    function paint(t) {
      const index = Math.min(beats.length-1,Math.floor(t*beats.length));
      if(index!==active){
        beats.forEach((beat,i)=>beat.hidden=i!==index);
        buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed', String(i===index)));
        active=index;
      }
      stage.style.setProperty('--aw-t',String(t));
      if(points.length) {
        const u = t*(points.length-1), i = Math.min(points.length-2,Math.floor(u));
        const a = points[i].dataset, b = points[i+1].dataset;
        if(i!==lastStep) {
          points.forEach((node,j)=>node.style.opacity=j===i||j===i+1?'1':'.18');
          before.setAttribute('d','M550 550L'+a.awX+' '+a.awY);
          after.setAttribute('d','M550 550L'+b.awX+' '+b.awY);
          one('[data-aw-number]').textContent=String(i+1).padStart(2,'0')+' / '+(points.length-1);
          one('[data-aw-angle]').textContent=b.awTurn+'°';
          lastStep=i;
        }
        const start = Number(a.awPos), delta = (Number(b.awPos)-start+360)%360;
        arc.setAttribute('d','M'+polar(start)+' A200 200 0 0 1 '+polar(start+delta*(.05+.95*ease(u-i,0,.95))));
      } else if(strips.length) {
        // Bend each baseline into its own oval by constant increments of angle.
        // The parameter starts near zero: sin(x)/x tends to 1 at a straight line.
        const lift=ease(t,.12,.36)*(1-ease(t,.49,.63));
        const bend=ease(t,.44,.96), theta=Math.max(.001,bend*Math.PI*2);
        for(const node of strips) {
          const lane=Number(node.dataset.awStrip), i=Number(node.dataset.awItem), n=Number(node.dataset.awCount);
          const k=i-(n-1)/2, angle=k*theta/n;
          const end=i===n-1, offset=lift*(end?36:-16);
          const rx=(1-bend)*75*n/theta+bend*(lane?169:244);
          const x=360+rx*Math.sin(angle)+offset;
          const y=203+lane*201+(lane?48:-53)*bend-105*(1-Math.cos(angle)-bend)+lift*(end?49:0);
          node.setAttribute('transform','translate('+x+' '+y+')');
          node.style.opacity=String(.24+.76*ease(t,-.06+i*.018,.025+i*.018));
          node.classList.toggle('aw-seal',end&&lift>.5);
        }
      } else if(ring) {
        ring.setAttribute('transform','rotate('+(-14+22*t)+' 320 285)');
        words.forEach((word,i)=>word.style.opacity=i===index?'1':'0');
      }
    }
    buttons.forEach((btn,i)=>btn.addEventListener('click',()=>{
      selectedY=window.scrollY;
      paint(i===0?(strips.length ? .15 : 0):i===buttons.length-1?1:(i+.5)/buttons.length);
    }));
    function attach(){
      detach?.();
      selectedY=undefined;
      paint(0);
      if(screen.matches) detach=follow(root,stage,({progress,travel})=>{
        if(selectedY===window.scrollY && !document.documentElement.matches('.directing,.recording'))return;
        selectedY=undefined;
        const edge=.5/Math.max(1,travel);
        paint(progress<=edge?0:progress>=1-edge?1:progress);
      });
    }
    attach();
    screen.addEventListener('change',attach);
  }
}
