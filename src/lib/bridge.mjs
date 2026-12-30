const passages = new Map();
function linkScenes(section, frameElement, anchor, duration, paint){
  const handoff = createHandoff(duration);
  let request, reset=true, reflow=false;
  const resetOnLayout = ()=> { reset=true; refresh(); };
  screen.addEventListener('change', resetOnLayout);
  window.addEventListener('resize', ()=>{ reflow=true; });
  window.addEventListener('hashchange', resetOnLayout);
  follow(section,frameElement,({top,travel})=>{
    cancelAnimationFrame(request);
    if (!screen.matches || travel<=0) {
      passages.delete(section);
      paint(1,1);
      reset=true;
      return;
    }
    const span = anchor.getBoundingClientRect().top-top;
    const start=scrollY+top;
    const position = crossing(0,span,-top,.75);
    const tail = unit((-top-span)/Math.max(1,travel-span));
    function play(){
      if(document.documentElement.classList.contains('directing')){
        reset=true;
        const progress=glide(position);
        passages.set(section,{start,end:start+span,progress});
        paint(progress,tail);
        return;
      }
      const {progress,running} = reflow && !reset
        ? handoff.reflow(position,performance.now())
        : handoff.sample(position,performance.now(),reset);
      reflow=false;
      reset=false;
      passages.set(section, {start,end:start+span,progress});
      paint(progress,tail);
      if(running) request=requestAnimationFrame(play);
    }
    play();
  });
}
linkScenes(night,$('.horizon'),$('#lake-year'),1380,drawLake);
