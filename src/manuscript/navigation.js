const byId=id=>document.getElementById(id);
const scenes=Array.from(document.querySelectorAll('article'));
const links=Array.from(document.querySelectorAll('aside li a'));
const jump=byId('jump');
const continuous=byId('continuous');
const initial=location.hash.slice(1);
const params=new URLSearchParams(location.search);
let active,chapter;

function view(read){
  document.body.classList.toggle('continuous',read);
  continuous.setAttribute('aria-pressed',String(read));
  active=null;
}

function follow(link,id,reader=false){
  const url=new URL(link.href);
  url.search='';
  if(!reader && document.body.classList.contains('continuous'))url.searchParams.set('read','1');
  // A translation preserves the original reader bookmark. A different cut starts at the scene.
  const fraction=params.get('progress');
  if(id===initial && link.id!=='other-cut' && /^[1-9]\d{0,3}$|^10000$/.test(fraction)){
    if(reader)id+='~'+fraction;
    else url.searchParams.set('progress',fraction);
  }
  url.hash=id;
  link.href=url.href;
}

function update(){
  const top=parseFloat(getComputedStyle(scenes[0]).scrollMarginTop);
  const line=Math.max(top+2,innerHeight*.23);
  const last=scrollY+innerHeight>=document.documentElement.scrollHeight-2;
  const target=byId(location.hash.slice(1));
  const distance=target?.matches('article') ? target.getBoundingClientRect().top-top : -Infinity;
  const anchored=Math.abs(distance)<2 || (last && distance>=0);
  const here=anchored ? target :
    scenes.findLast(scene=>scene.offsetHeight && (last||scene.getBoundingClientRect().top<=line))||scenes[0];
  if(here===active)return;
  active=here;
  follow(byId('back-to-reader'),here.id,true);
  follow(byId('other-cut'),here.dataset.shared);
  follow(byId('translation'),here.id);
  const index=links.findLastIndex(link=>{
    const start=byId(link.hash.slice(1));
    return start===here || !!(start.compareDocumentPosition(here)&Node.DOCUMENT_POSITION_FOLLOWING);
  });
  if(index===chapter||index<0)return;
  links[chapter]?.removeAttribute('aria-current');
  chapter=index;
  jump.selectedIndex=index;
  const link=links[index];
  link.setAttribute('aria-current','location');
  const panel=link.closest('aside');
  const y=link.getBoundingClientRect().top-panel.getBoundingClientRect().top;
  if(y<0||y+link.offsetHeight>panel.clientHeight)panel.scrollTop+=y-panel.clientHeight/2;
}

function changeView(read){
  const here=scrollY>20?active:null;
  view(read);
  const url=new URL(location.href);
  if(here?.id!==initial)url.searchParams.delete('progress');
  if(read)url.searchParams.set('read','1');
  else url.searchParams.delete('read');
  url.hash=here?.id||'';
  history.replaceState(null,'',url);
  here?.scrollIntoView();
  update();
}

continuous.hidden=jump.hidden=false;
view(params.get('read')==='1');
continuous.onclick=()=>changeView(!document.body.classList.contains('continuous'));
byId('current-cut').onclick=event=>{
  event.preventDefault();
  changeView(false);
};
jump.onchange=()=>{
  location.hash=jump.value;
  byId(jump.value).scrollIntoView();
};
addEventListener('scroll',update,{passive:true});
addEventListener('pageshow',update);
addEventListener('hashchange',update);
addEventListener('resize',()=>{active=null;update()});
update();
