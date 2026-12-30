// Chapter V shares the reader's reversible camera and suspend/resume policy.
{
  const range=(x,a=0,b=1)=>Math.min(1,Math.max(0,(x-a)/(b-a)));
  const ease=(x,a=0,b=1)=>{
    const t=range(x,a,b);
    return t*t*(3-2*t);
  };
  for(const root of all('.lesson-film')){
    const stage=root.querySelector('.lesson-stage');
    const notes=[...root.querySelectorAll('.lesson-note p')];
    const rows=[...root.querySelectorAll('[data-lesson-row]')];
    const marks=[...root.querySelectorAll('[data-lesson-ink]')];
    const dials=[...root.querySelectorAll('[data-lesson-clock]')];
    const kind=root.dataset.motion;
    let last,detach;
    const paint=value=>{
      if(value===last)return;
      last=value;
      const flat=value===null,u=flat?1:value;
      const step=Math.min(notes.length-1,Math.floor(u*notes.length));
      for(const [i,note] of notes.entries()){
        note.hidden=i!==step;
        if(i===step)note.style.transform='translateY('+(.14*(1-ease(u*notes.length-i,0,.08)))+'em)';
      }
      const variable=(name,n)=>stage.style.setProperty('--lesson-'+name,n);
      variable('time',u);
      if(kind==='incense'){
        const elapsed=8*range(u,.06,.73);
        for(const [i,row] of rows.entries()){
          const n=i?5:8;
          const active=Math.min(elapsed,n);
          row.style.setProperty('--burn',active/8);
          dials[i].textContent=active.toFixed(1);
        }
        variable('saved',ease(u,.46,.75));
      }
      if(kind==='homophones'){
        const voice=flat?1:ease(u,.31,.53);
        variable('voice',voice);
        variable('join',ease(u,.69,.98));
        marks.forEach((mark,i)=>{
          const angle=(i/marks.length)*2*Math.PI;
          mark.style.transform='translateY('+Math.sin(angle*5-u*9)*voice*.25+'em)';
        });
      }
      if(kind==='twonotes'){
        variable('offer',ease(u,.14,.43));
        variable('take',ease(u,.6,.85));
      }
      if(kind==='likelihood'){
        const v=ease(u,.35,.69);
        variable('reveal',ease(u,.19,.32));
        variable('sample',ease(u,.75,.95));
        for(const [i,mark] of marks.entries()){
          const fill=range(v*4-i);
          mark.style.setProperty('--fill',fill);
        }
      }
      if(kind==='archiveweight'){
        for(const [i,mark] of marks.entries()){
          const reached=range(u,.05,.63)*marks.length-i;
          mark.style.opacity=String(.12+.88*ease(reached,-.8,1));
        }
        variable('focus',ease(u,.62,.83));
      }
      if(kind==='twocopies'){
        variable('compare',ease(u,.29,.77));
        for(const [i,row] of rows.entries()){
          row.style.setProperty('--seen',ease(u,.04*i,.14+.04*i));
          row.style.setProperty('--read',ease(u,.37+.035*i,.56+.035*i));
        }
      }
      if(kind==='linebreak'){
        for(const [i,row] of rows.entries()){
          const progress=flat?1:range(u,.06+i*.29,.31+i*.29);
          [...row.children].forEach((line,k)=>{
            line.style.transform='scaleX('+ease(progress*11,k,k+1)+')';
          });
        }
      }
    };
    function attach(){
      detach?.();
      detach=undefined;
      if(!screen.matches)paint(null);
      else detach=follow(root,stage,({progress,travel})=>paint(progress>=1-.5/Math.max(travel,1)?1:progress));
    }
    screen.addEventListener('change',attach);
    attach();
  }
}
