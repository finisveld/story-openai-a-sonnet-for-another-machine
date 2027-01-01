// In the printed edition each quote sits in its original reading order.
// Move the actual ink onto the corresponding sheet only while it fits.
{
  const views=[];
  for(const root of all('.waiting-take')){
    const scene=root.dataset.waiting;
    const stage=root.querySelector('.waiting-stage');
    const copy=stage.querySelector('.copy');
    const source=[...copy.children];
    const slips=source.filter(el=>el.dataset.paper);
    const groups=[];
    let prefix=[];
    for(const el of source){
      if(el.dataset.paper)continue;
      prefix.push(el);
      if(el.matches('time,.rubric'))continue;
      groups.push(prefix);
      prefix=[];
    }
    const lines=groups.map(()=>{
      const line=document.createElement('div');
      line.className='waiting-caption';
      return line;
    });
    const times=groups.map(group=>finalReadMs(group.map(el=>el.textContent.trim()).join('\n'),readerRoot.lang));
    if(scene==='appeal')times[1]+=finalReadMs(slips[0].textContent,'en');
    if(scene==='worklog'){
      times[5]+=finalReadMs(slips[0].textContent,'en');
      times[6]=Math.max(times[6],4950);
    }
    if(scene==='answer')times[3]+=1800;
    const plan=readingPlan(times);
    if(scene==='answer'){
      // The employee's 3.48-second line and the 4.85-second gloss fit in
      // the nine seconds before the lead adds a headline. Clock both edges
      // directly because distinct exposures can round to one scroll pixel.
      plan.splice(4,2,[2,0,9000,'employee-reply']);
      plan[5][3]='forwarded-reply';
    }
    root.style.setProperty('--span',(times.length-.5)*61+'svh');
    root.dataset.frames=String(lines.length);

    const ink=(key,value)=>stage.style.setProperty('--'+key,String(value));
    const post=()=>ink('sent',0);
    const pass=()=>ink('sent',1);
    if(scene==='answer'){
      clockedCuts.set('employee-reply',post);
      clockedCuts.set('forwarded-reply',pass);
    }
    const tally=stage.querySelectorAll('.waiting-votes path');
    function draw(x){
      if(!root.classList.contains('has-focus'))return;
      const phase=(start,length)=>glide((x-start)/length);
      const pos=scene==='answer'&&x>=2&&x<3?2+phase(2.955,.045):focalPosition(x,lines.length);
      for(const [i,line] of lines.entries()){
        const distance=Math.abs(pos-i);
        line.style.opacity=1-glide((distance-.08)/.48);
        line.inert=distance>.5;
      }
      if(scene==='appeal'){
        ink('unseal',phase(0,1.29));
        ink('plea',phase(.7,.28)*(1-phase(2.03,.5)));
        ink('fault',phase(1.84,.45)*(1-phase(2.39,.62)));
        ink('lift',phase(2.53,.88)*(1-phase(3.51,.52)));
        ink('second',phase(3.89,.75));
        ink('banks',phase(4.35,1.07));
      }
      if(scene==='door'){
        ink('near',phase(0,2.9));
        ink('recess',phase(2.08,.77));
        ink('ajar',phase(2.94,.56));
      }
      if(scene==='worklog'){
        ink('utc',phase(.87,.55));
        ink('zones',1-phase(2.05,.57));
        ink('votes',phase(2.63,.44)*(1-phase(3.53,.39)));
        for(const [i,vote] of tally.entries())vote.style.opacity=phase(2.94+i*.069,.055);
        ink('record',phase(3.61,.47)*(1-phase(5.52,.42)));
        ink('addressee',phase(4.41,.44));
        ink('reply',phase(5.12,.41));
        ink('interval',phase(5.72,.24));
        ink('second-hand',phase(6,.5));
      }
      if(scene==='answer'){
        ink('leave',phase(.7,1.17));
        ink('received',phase(1.82,.18));
        ink('heading',phase(2.1,.84));
        ink('sent',x>=3?1:0);
        if(clockCue?.draw===post||clockCue?.draw===pass)clockCue.draw();
        ink('compare',phase(3.16,.5));
        ink('readback',phase(3.8,.56));
        ink('seal',phase(4.08,.42));
      }
    }

    let bound=false;
    function compose(){
      if(!root.classList.contains('has-focus')){
        for(const el of slips)stage.querySelector('[data-print="'+el.dataset.paper+'"]').append(el);
        groups.forEach((group,i)=>lines[i].append(...group));
        copy.replaceChildren(...lines);
        root.classList.add('has-focus');
      }
      const enough=lines.every(line=>line.offsetHeight<=copy.clientHeight+1);
      if(!enough){release();return}
      if(!bound){addTake(root,stage,plan,draw);bound=true}
      else performed.set(root,{stage,plan});
    }
    function release(){
      root.classList.remove('has-focus');
      performed.delete(root);
      copy.replaceChildren(...source);
    }
    views.push({compose,release});
  }
  if(views.length){
    // The shared stage-reading pass remaps adjacent takes after this pass.
    const frame=()=>views.forEach(v=>screen.matches?v.compose():v.release());
    frame();
    document.fonts.ready.then(frame);
    window.addEventListener('resize',frame);
    screen.addEventListener('change',frame);
  }
}
