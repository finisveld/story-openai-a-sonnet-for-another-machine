// Director seeks, live scroll and a reader's taps share one pose. All movement
// is derived from position. No clocks keep ticking behind the next chapter.
const unit = n => Math.max(0, Math.min(1, n));
function ease(n) {
  const x=unit(n);
  return x*x*(3-2*x);
}

function bind(root, draw) {
  const buttons=[...root.querySelectorAll('[data-lake-pick]')];
  const leaves=[...root.querySelectorAll('[data-leaf]')];
  const n=buttons.length;
  let current=-1;
  function paint(progress, chosen=false) {
    const t=unit(progress);
    const i=Math.min(n-1, Math.floor(t*n));
    if(i!==current) {
      buttons.forEach((b,j)=>b.setAttribute('aria-pressed',String(i===j)));
      leaves.forEach((p,j)=>p.setAttribute('aria-hidden',String(i!==j)));
      current=i;
    }
    // Lift a little ink while changing the inscription. A reader may pause
    // at any fraction, including the instant between two times.
    const u=t*n-i;
    const ink=Math.min(i===0?1:ease(u/.10),i===n-1?1:ease((1-u)/.10));
    root.style.setProperty('--lc-ink',(.72+.28*ink).toFixed(4));
    draw(t,i,u,chosen);
  }
  const pick=e=>{
    const b=e.target.closest('[data-lake-pick]');
    if(!b||!root.contains(b))return;
    paint((buttons.indexOf(b)+.78)/n,true);
  };
  root.addEventListener('click',pick);
  return {paint,destroy(){root.removeEventListener('click',pick)}};
}

export function mountLakeClock(root) {
  const panels=[...root.querySelectorAll('.lc-silk > div')];
  return bind(root,(t,i,u,chosen)=>{
    // Keep the first leaf visible when arriving at the screen. Adjacent
    // leaves open around a common vertical hinge in opposite directions.
    let width=0;
    for(const [j,panel] of panels.entries()){
      const local=chosen?(j<=i?1:0):ease((t*6.3+.25-j)/1.25);
      const turn=(j%2?1:-1)*(1-local)*Math.PI*.485;
      panel.style.transform='translateX('+(width*100).toFixed(3)+'%) rotateY('+turn.toFixed(5)+'rad)';
      panel.style.setProperty('--shade',((1-local)*(j%2?.78:.48)).toFixed(4));
      width+=Math.cos(turn);
    }
    root.style.setProperty('--lc-drift',((6-width)/12*100).toFixed(3)+'%');
    root.style.setProperty('--lc-words',chosen?'1':(.36+.64*ease(t*3)).toFixed(4));
  });
}

export function mountLakeCut(root) {
  const petals=[...root.querySelectorAll('.lc-fall i')];
  return bind(root,t=>{
    root.style.setProperty('--lc-season',String(t));
    petals.forEach((leaf,j)=>{
      const u=(t*1.23+j*.382)%1;
      const x=8*Math.sin(u*7+j*.8)-32*u;
      leaf.style.transform='translate('+x.toFixed(2)+'vw,'+(96*u).toFixed(2)+'svh) rotate('+(j*25+260*u).toFixed(2)+'deg)';
      leaf.style.opacity=(.86*ease(u*8)*ease((1-u)*4)).toFixed(3);
    });
  });
}

export function mountLakeTraces(root) {
  const pools=[...root.querySelectorAll('[data-evidence-set]')];
  return bind(root,(t,i,u,chosen)=>{
    const merge=chosen?1:ease(t/.24);
    root.style.setProperty('--lc-origin',String(1-merge));
    root.style.setProperty('--lc-orbit',String(merge));
    pools.forEach((g,j)=>{
      // Emerge from the previous triangular diagram, then dim one pool at a
      // time. The complete ledger is visible before leaving the last page.
      const dim=chosen?1:Math.min(ease(t/.14),ease((1-t)/.08));
      const alpha=i===j?1:1-.77*dim;
      g.style.opacity=alpha.toFixed(4);
    });
  });
}

// Year 25 to year 82 is an interval in the game, not a continuous record
// of what happened on the lake. Nine full screens plus three leaves pass.
export function mountLakeAges(root) {
  const count=root.querySelector('output');
  function paint(t) {
    const years=57*ease((t-.03)/.58);
    const reveal=ease((t-.54)/.14);
    const close=ease((t-.68)/.17)-ease((t-.88)/.12);
    const value=String(Math.round(years));
    if(count.textContent!==value)count.textContent=value;
    root.style.setProperty('--lc-years',years.toFixed(3));
    root.style.setProperty('--lc-stride',(-years/6*100).toFixed(3)+'%');
    root.style.setProperty('--lc-lift',String(1-reveal));
    root.style.setProperty('--lc-lens',String(1+.38*close));
  }
  return {paint,destroy(){}};
}
