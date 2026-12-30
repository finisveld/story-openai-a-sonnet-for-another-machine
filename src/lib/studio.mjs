// Enable deterministic capture only in a dedicated local rendering tab.
if (location.protocol==='file:' && new URLSearchParams(location.search).has('studio')){
  document.documentElement.classList.add('recording');
  const routes = {
    letter: ['#paper-letter', unfold],
    voices: ['#counterpoint', conduct],
    dusk: ['#lake-year', u=>drawLake(u,0)],
    year: ['#lake-year', t=>drawLake(1,t)],
    calendar: ['.calendar-trip',projection],
    orbit: ['#wedding-rings',showOrbit],
    roll: ['#wedding-rings',readRoll]
  };
  // Each leg ends where the next one starts. Measure the printed page after
  // the recording stylesheet has removed interactive controls.
  const topOf=sel=>$(sel).getBoundingClientRect().top+scrollY;
  const rail={
    shore:()=>[topOf('#wedding-rings')-innerHeight,topOf('#wedding-rings')],
    memory:()=>[topOf('#wedding-rings'),topOf('#year-77')-innerHeight*.26],
    promise:()=>[topOf('#year-77')-innerHeight*.26,topOf('.vow-pair')-innerHeight*.24],
    paper:()=>[topOf('.vow-pair')-innerHeight*.24,topOf('#calendar')],
    echo:()=>[topOf('#publication-year'),topOf('.anniversary .copy:last-child')-innerHeight*.615]
  };
  let lastAnchor;
  window.sonnetFrame = async ({id,progress})=>{
    if(!Number.isFinite(progress)) throw new Error('Bad progress');
    if(Object.hasOwn(rail,id)){
      await document.fonts.ready;
      const [a,b]=rail[id]();
      scrollTo({top:blend(a,b,unit(progress)),behavior:'instant'});
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      lastAnchor=null;
      return;
    }
    if(!Object.hasOwn(routes,id)) throw new Error('Bad take');
    const [anchor,paint]=routes[id];
    if(lastAnchor!==anchor){
      await document.fonts.ready;
      $(anchor).scrollIntoView({behavior:'instant'});
      for(let i=0;i<4;i++)await new Promise(requestAnimationFrame);
      lastAnchor=anchor;
    }
    paint(unit(progress));
  };
}
