// Chapter VIII. Every state comes from the current reader position. The paper
// can run backwards and the capture tab can land anywhere without a warmup.
{
  const ramp=(v,a,b)=>Math.min(1,Math.max(0,(v-a)/(b-a)));
  const ease=(v,a,b)=>{const t=ramp(v,a,b);return t*t*(3-2*t)};
  for(const root of all('.elsewhere-cut')){
    const kind=root.dataset.motion;
    const stage=root.querySelector('.ec-stage');
    const rows=[...stage.querySelectorAll('[data-ec-row]')];
    const notes=[...stage.querySelectorAll('[data-ec-caption]')];
    const points=[...stage.querySelectorAll('[data-ec-cell]')];
    const set=(name,v)=>stage.style.setProperty('--ec-'+name,String(v));
    const words=stage.querySelector('[data-ec-words]');
    const years=stage.querySelector('[data-ec-years]');
    const threads=rows.map(el=>[...el.querySelectorAll('.ec-dashes i')]);
    let detach,last;
    function paint(value){
      if(last===value)return;
      last=value;
      const flat=value===null;
      const u=flat?1:value;
      const active=Math.min(notes.length-1,Math.floor(u*notes.length));
      notes.forEach((p,i)=>{
        p.hidden=i!==active;
        if(i===active)p.style.transform='translateY('+(.24*(1-ease(u*notes.length-i,0,.13)))+'em)';
      });
      set('time',u);
      if(kind==='scopebook'){
        const scroll=flat?3:Math.min(3,Math.max(0,u*4-.5));
        const index=Math.floor(scroll),y=index+ease(scroll-index,.22,.78);
        set('entry',y);
        rows.forEach((row,i)=>row.style.opacity=String(flat?1:.25+.75*(1-ease(Math.abs(y-i),0,1))));
      } else if(kind==='wagepaper'){
        rows.forEach((row,i)=>{
          const reach=flat?1:ease(u,i?.27:.06,i?.51:.31);
          row.style.setProperty('--ec-reach',String(reach));
          row.style.setProperty('--ec-sign',String(i?-1:1));
        });
        set('meet',ease(u,.61,.98));
      } else if(kind==='learntype'){
        set('append',ease(u,.17,.31));
        set('close',ease(u,.32,.53));
        set('read',ease(u,.5,.59)*(1-ease(u,.7,.76)));
        set('verb',ease(u,.69,.84));
      } else if(kind==='prices'){
        // This sketch records only which places are independent. No song
        // symbols, notes or words are transcribed or reconstructed here.
        const filled=flat?64:u<.2?1+Math.round(3*ramp(u,.02,.16)):
          u<.4?4+Math.round(12*ramp(u,.20,.36)):16+Math.round(48*ramp(u,.40,.60));
        let paid=0;
        const highlight=ease(u,.55,.65)*(1-ease(u,.81,.96));
        for(const [i,point] of points.entries()){
          const gold=point.classList.contains('ec-gold');
          if(i<filled&&gold)paid++;
          point.style.opacity=String(i<filled?(gold?1:.82-.62*highlight):.085);
          point.style.transform='scale('+(i<filled?gold?1+.12*highlight:1:.55)+')';
        }
        words.textContent=String(filled);
        years.textContent=String(paid);
        set('unfold',ease(u,.12,.63));
      } else if(kind==='unsent'){
        for(const [i,row] of rows.entries()){
          const v=flat?1:ramp(u,i*.5,(i+1)*.5);
          row.style.setProperty('--ec-sent',ease(v,.78,.96));
          row.style.opacity=String(flat?1:i===0?1-.50*ease(u,.48,.57):.22+.78*ease(u,.40,.54));
          const count=threads[i].length;
          threads[i].forEach((dash,n)=>dash.style.opacity=String(.16+.84*ease(ramp(v,.14,.78)*count,n,n+1)));
        }
      } else if(kind==='conjunction'){
        set('added',ease(u,.17,.29)*(1-ease(u,.53,.64)));
        set('lift',ease(u,.48,.67));
        set('later',ease(u,.56,.69));
      }
    }
    function attach(){
      detach?.();detach=undefined;
      if(!screen.matches)paint(null);
      else detach=follow(root,stage,({progress,travel})=>{
        const margin=.5/Math.max(1,travel);
        paint(progress<margin?0:progress>=1-margin?1:progress);
      });
    }
    screen.addEventListener('change',attach);
    attach();
  }
}
