// Make a shot out of the actual evidence in the document. Links, selection,
// source language, screen order and the existing hands-on controls survive.
const displays=[];
const objectCues=new WeakMap();
function directObject(element,fn){
  const view=objectCues.get(element);
  if(!view)return false;
  view.drive=fn;
  return true;
}
function showEvidence(reveal,nodes,plan,paint,span){
  const items=nodes.filter(Boolean);
  if(!items.length)return;
  const first=items[0],last=items.at(-1);
  const host=first.parentElement;
  const root=document.createElement('div'),stage=document.createElement('div');
  root.className='evidence-set';
  root.dataset.reveal=reveal;
  root.dataset.ownCamera='';
  root.style.setProperty('--run',(span||Math.max(116,58*(plan.length-1)))+'svh');
  stage.className='evidence-view';
  root.append(stage);
  if(host.matches('.copy')){
    const trailing=host.cloneNode(false);
    trailing.removeAttribute('id');
    while(last.nextSibling)trailing.append(last.nextSibling);
    host.after(root);
    if(trailing.childElementCount)root.after(trailing);
  }else first.before(root);
  stage.append(...items);
  if(host.matches('.copy')&&!host.childElementCount)host.remove();
  const state={root,stage,plan};
  const write=(name,value)=>stage.style.setProperty('--'+name,String(value));
  for(const node of items)objectCues.set(node,state);
  state.draw=(x,w,h)=>{
    if(!root.classList.contains('in-lens'))return;
    const progress=(a,b)=>glide((x-a)/(b-a));
    paint({x,w,h,progress,write,stage,items,drive:state.drive});
  };
  displays.push(state);
  return stage;
}
function fitEvidence(){
  for(const {root,stage,plan,draw} of displays){
    const show=screen.matches;
    root.classList.toggle('in-lens',show);
    if(!show){performed.delete(root);continue}
    if(!root.dataset.mounted){
      addTake(root,stage,plan,draw);
      root.dataset.mounted='true';
    }else performed.set(root,{stage,plan});
  }
}

// The employee's answer came in two parts. Both times stay on the page
// while the lower line develops, including the spelling of the original.
{
  const slips=$('#festival .proof-messages');
  if(slips){
    showEvidence('relay',[slips],[[0,2100,3150],[1,1200,2450],[2,2000]],({progress,write})=>{
      write('received',progress(.65,1.04));write('cross',progress(.03,1.64));
    });
  }
}
{
  const dial=$('.translation-time'),pages=$('.double-line');
  if(dial&&pages){
    showEvidence('translation',[dial,pages],[[0,1700,5400],[1,1150,1720],[2,1370,2170],[3,2100,1860],[4,1260,2150],[5,3200]],
    ({x,drive,progress,write})=>{
      drive?.(unit(x));
      write('readout',progress(1.1,1.91));
      write('turn',progress(1,1.88));
      write('gloss',progress(2,2.87));
      write('pair',progress(3.1,4));
      write('answer',progress(4,4.87));
    });
  }
  const parallel=$('.parallel-proof');
  if(parallel){
    showEvidence('paired',[parallel],[[0,1040,3290],[1,1750,3450],[2,1570,2080],[3,3300]],({x,progress,drive,write})=>{
      const a=progress(0,.93),b=progress(1.01,1.99);
      drive?.(a,b);
      write('first',a);write('second',b);write('compare',progress(2,2.92));
    });
  }
  const loom=$('.loom');
  if(loom){
    showEvidence('loom',[loom],[[0,2450,4630],[1,1650,2340],[2,2970,1370],[3,2100]],({progress,write,drive})=>{
      const step=progress(.06,.97),contrast=progress(1.04,2)*(1-progress(2.17,3));
      drive?.(step,contrast);
      write('weight',step);write('difference',contrast);
    });
  }
  const group=$('#trial-strips');
  if(group){
    const intro=group.previousElementSibling;
    const next=group.nextElementSibling;
    const ending=next.nextElementSibling;
    const rest=p=>Math.max(2600,finalReadMs(p.innerText,readerRoot.lang)-3100);
    showEvidence('strips',[intro,group,next,ending],[[0,1200,3300],[1,rest(intro),1790],[2,690,3440],[3,rest(next),1800],[4,rest(ending),2800],[5,1800]],
      ({progress,drive,write})=>{
        const first=progress(.05,1),second=progress(2,3);
        write('units',first);write('change',progress(1,2));write('other',second);write('caveat',progress(3,4));
        drive?.(first,second);
      });
  }
}

// Carry the same two input characters across all three local readings.
// These are existing samples. Never generate or complete a line here.
{
  const begin=$('#remaining-voice'),art=begin?.querySelector('.original');
  if(art){
    showEvidence('architecture',[art],[[0,1300,3500],[1,2000,2860],[2,1850]],({progress,write})=>{
      write('near',progress(0,1));write('return',progress(1,2));
    });
  }
  const leaflet=begin?.querySelector('.sample-leaf');
  const runs=leaflet?[leaflet]:all('#remaining-voice .take');
  if(runs.length){
    let chosen=null;
    const buttons=all('#remaining-voice [data-seed]');
    for(const button of buttons)button.addEventListener('click',e=>{
      if(e.isTrusted)chosen=scrollY;
    });
    const trial=showEvidence('readings',runs,[[0,1100,3660],[1,1880,1800],[2,1900,2000],[3,3100]],({x,progress,write})=>{
      const pick=x<1.58?0:x<2.55?1:2;
      if(chosen!==scrollY||activeDirector||recording){
        chosen=null;
        const button=buttons[pick];
        if(button&&button.getAttribute('aria-pressed')!=='true')button.click();
      }
      trial.dataset.trial=String(pick);
      write('first',progress(0,.93));write('second',progress(1.12,1.84));write('third',progress(2.09,2.9));
    });
  }
  const pair=$('#two-echoes .echo-pair');
  if(pair){
    const first=pair.previousElementSibling;
    const earlier=first.previousElementSibling;
    const firstLine=earlier.previousElementSibling;
    showEvidence('echoes',[earlier,first,pair,pair.nextElementSibling],[
      [0,2550,3300],[1,1800,1950],[2,2350,4100],[3,2800,3600],[4,2330,2300],[5,3900]
    ],({progress,write})=>{
      write('develop',progress(0,1));write('compare',progress(1,2));write('pear',progress(2,3));
      write('together',progress(3,4));write('question',progress(4,5));
    });
    if(firstLine?.matches('.echo-sample'))firstLine.classList.add('echo-strip');
  }
}

// In the short cut the same flowers are seen twice. Keep the first image
// unmarked. Only the later reader's plate is allowed to supply the numbers.
if(isShort){
  const original=$('#two-letters .original');
  if(original){
    const notes=original.nextElementSibling;
    const [,teach]=notes.querySelectorAll('p');
    showEvidence('watercolour',[original,notes],[
      [0,1540,3250],[1,1550,2630],[2,1250,1960],[3,1700,2920],[4,Math.max(2620,finalReadMs(teach.textContent,readerRoot.lang)-1950)]
    ],({progress,write})=>{
      write('seen',progress(.12,.88));
      write('approach',progress(.3,1.92));
      write('recede',progress(2.2,3.7));
      write('next',progress(2.37,3.01));
    });
  }
  const reply=$('#cafe-painting .original');
  if(reply){
    // This small, single annotated plate has to be ready on a direct jump.
    // Let the opening load first, even on the short cut.
    const tracing=reply.querySelector('img');
    tracing.fetchPriority='low';
    tracing.loading='eager';
    const gloss=reply.nextElementSibling;
    const note=gloss.lastElementChild;
    showEvidence('annotation',[reply,gloss],[
      [0,2410,3660],[1,1830,2330],[2,1630,1620],[3,1830,2180],
      [4,inEnglish?4250:2510,2210],[5,Math.max(2350,finalReadMs(note.textContent,readerRoot.lang)-1900)]
    ],({progress,write})=>{
      write('diagram',progress(.05,1));
      write('margin',progress(1.12,2.18));
      write('jade',progress(1.81,2.71));
      write('flower',progress(3,3.87));
      write('signature',progress(4.09,4.72));
    });
  }
}
