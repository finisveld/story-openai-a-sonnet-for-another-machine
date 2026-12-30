for(const line of all('.vow-pair p')){
  follow(line,line,({top})=>{
    const ink=screen.matches?glide((innerHeight*.96-top)/(innerHeight*.19)):1;
    line.style.setProperty('--ink',String(.27+.73*ink));
    line.style.setProperty('--rise',String((1-ink)*14)+'px');
  });
}
const calendarMs=2350;
const dateReel=createYearShot(1949,2026,{durationMs:calendarMs,holdMs:110});
const wheels=all('.type-date span');
function projection(progress){
  const {columns,fromOpacity,toOpacity}=dateReel(progress*calendarMs);
  columns.forEach(({current,next,offset},i)=>{
    const wheel=wheels[i];
    wheel.firstElementChild.textContent=current;
    wheel.lastElementChild.textContent=next;
    wheel.style.setProperty('--offset',(-100*offset)+'%');
  });
  const page=$('.year-cards');
  page.style.setProperty('--then',String(fromOpacity));
  page.style.setProperty('--now',String(toOpacity));
  page.style.setProperty('--tilt',blend(-3,1,progress)+'deg');
}
linkScenes($('.calendar-trip'),$('.calendar-page'),$('#publication-year'),calendarMs,projection);

// As the annotation arrives the same sheet recedes into a smaller imprint.
const epilogue=$('.anniversary .copy:last-child');
follow(epilogue,epilogue,({top})=>{
  const t=screen.matches?glide((innerHeight*1.08-top)/(innerHeight*.465)):0;
  $('.year-cards').style.setProperty('--scale',String(1-.5*t));
});
