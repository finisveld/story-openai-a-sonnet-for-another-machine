import {createStoryCamera} from '../lib/shot-settle.mjs';
import {catalogue,studyFrame} from './catalogue.mjs';
import {paintStudy} from './illustrations.mjs';

export function mountStudies(){
  const $=s=>document.querySelector(s);
  const shelf=$('#shelf'),reader=$('#study'),archive=$('.archive');
  const sample=$('#sample').getContext('2d'),plate=$('#plate').getContext('2d');
  const heading=$('#heading'),passages=$('.passages'),play=$('#play'),slider=$('#playhead');
  const report=$('#report'),language=$('#study .translate'),alternate=language.href;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let shot,position=0,run=0,began=0,request=0,limit=0,hover;
  const camera=createStoryCamera({enabled:()=>!!shot&&!run&&!reduced.matches,landing:()=>null,repaint:readScroll});
  const byId=id=>catalogue.find(s=>s.id===id);
  function proof(id){
    if(hover===id)return;
    hover=id;
    paintStudy(sample,id,id==='score'?.77:id==='pebble'?.43:.71);
  }
  proof('wool');
  for(const item of shelf.querySelectorAll('[data-study]')){
    for(const event of ['pointerenter','focus'])item.addEventListener(event,()=>proof(item.dataset.study));
  }
  function updateButton(){
    const state=run?'pause':position>=.9999?'restart':'play';
    play.setAttribute('aria-label',play.dataset[state]);
    play.title=play.dataset[state];
    play.setAttribute('aria-pressed',String(!!run));
  }
  function draw(t){
    position=Math.max(0,Math.min(t,1));
    const {x,ink}=studyFrame(shot,position*shot.duration);
    const active=ink.indexOf(Math.max(...ink));
    const picture=reduced.matches?[.15,.385,.602,.935][active]:x;
    paintStudy(plate,shot.id,picture);
    for(const [i,line] of Array.from(passages.children).entries()){
      const visibility=reduced.matches?Number(i===active):Math.max(0,ink[i]*1.7-.7);
      line.style.opacity=visibility;
      line.style.transform='translateY('+(reduced.matches?0:(1-ink[i])*(i>active?.5:-.5))+'em)';
      line.setAttribute('aria-hidden',String(i!==active));
    }
    slider.value=String(Math.round(position*10000));
    language.href=alternate+'#'+shot.id+'~'+slider.value;
    updateButton();
  }
  function readScroll(){
    if(shot&&!run)draw(camera.position()/limit);
  }
  function seek(t){
    scrollTo({top:Math.round(limit*t),behavior:'instant'});
    draw(t);
  }
  function pause(){
    if(!run)return;
    cancelAnimationFrame(run);run=0;
    camera.holdOff();
    updateButton();
  }
  function tick(now){
    if(!run||!shot)return;
    const t=Math.min(1,(now-began)/shot.duration);
    seek(t);
    if(t===1)pause();
    else run=requestAnimationFrame(tick);
  }
  function toggle(){
    if(!shot)return;
    if(run)return pause();
    camera.holdOff();
    if(position>=.9999)seek(0);
    began=performance.now()-position*shot.duration;
    run=requestAnimationFrame(tick);
    updateButton();
  }
  function measure(){
    if(!shot)return;
    limit=Math.max(1,document.documentElement.scrollHeight-innerHeight);
    seek(position);
  }
  function enter(){
    pause();
    const [id,mark]=location.hash.slice(1).split('~');
    const old=shot;
    shot=byId(id);
    reader.hidden=!shot;
    shelf.hidden=!!shot;
    if(!shot){
      if(old)$('[data-study="'+old.id+'"]').focus();
      return;
    }
    const copy=archive.querySelector('#'+shot.id);
    report.href=shot.source;
    report.querySelector('small').textContent='B'+shot.first+'–'+shot.last+' ↗';
    heading.textContent=copy.querySelector('h2').textContent;
    passages.replaceChildren(...Array.from(copy.querySelectorAll('p'),node=>node.cloneNode(true)));
    position=/^\d{1,5}$/.test(mark)?Math.min(1,Number(mark)/10000):0;
    measure();camera.holdOff();
    heading.focus({preventScroll:true});
  }
  archive.hidden=true;
  history.scrollRestoration='manual';
  play.addEventListener('click',toggle);
  slider.addEventListener('input',()=>{pause();seek(slider.valueAsNumber/10000)});
  for(const type of ['wheel','touchstart','pointerdown'])window.addEventListener(type,e=>{
    if(e.type==='wheel'||!play.contains(e.target))pause();
  },{passive:true});
  window.addEventListener('keydown',event=>{
    if(!shot||event.target.closest('input,button,a'))return;
    if(event.key===' '){event.preventDefault();if(!event.repeat)toggle()}
    else if(event.key==='Escape'){location.hash='shelf'}
    else if(['PageUp','PageDown','ArrowUp','ArrowDown','Home','End'].includes(event.key))pause();
  });
  window.addEventListener('resize',measure);
  reduced.addEventListener('change',readScroll);
  window.addEventListener('scroll',()=>{
    if(request||run||!shot)return;
    request=requestAnimationFrame(()=>{request=0;readScroll()});
  },{passive:true});
  window.addEventListener('hashchange',enter);
  window.addEventListener('pagehide',pause);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
  enter();
}