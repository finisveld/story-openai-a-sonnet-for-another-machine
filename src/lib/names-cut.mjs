// Every pose is a function of the measured position, including a jump backwards
// in the recording tab. The historical clock and the camera have different units.
{
  const fade = (value, start, end) => {
    const t = Math.min(1, Math.max(0, (value-start)/(end-start)));
    return t*t*(3-2*t);
  };
  const cut = (value, keys) => {
    const next=keys.findIndex(([time])=>time>value);
    if(next<0)return keys.at(-1).slice(1);
    if(next===0)return keys[0].slice(1);
    const a=keys[next-1],b=keys[next],mix=fade(value,a[0],b[0]);
    return a.slice(1).map((v,i)=>v+mix*(b[i+1]-v));
  };
  // Centre of the crop in pixels of the 1100-square original, then scale.
  // Let the rim pass through the field of view and return the whole picture.
  const details=[
    [0,550,550,1],[.12,455,577,1.52],[.24,404,596,2.36],[.31,404,596,2.46],
    [.48,735,632,2.46],[.56,735,632,2.28],[.68,563,577,1.34],
    [.75,555,578,1.29],[.91,861,793,2.38],[1,550,550,1]
  ];
  for (const root of all('.name-letter')) {
    const stage=root.querySelector('.name-plate');
    const lines=[...root.querySelectorAll('.name-lines p')];
    const rows=[...root.querySelectorAll('.name-slips li')];
    const chorus=[...root.querySelectorAll('.name-voices li')];
    const headline=root.querySelector('.name-first');
    const dancers=[...root.querySelectorAll('.name-letterform')];
    const calls=[...root.querySelectorAll('.name-calls span')];
    const quote=root.querySelector('.name-summary');
    const picture=root.querySelector('.original img');
    let previous;
    const paint=progress=>{
      if(previous===progress)return;
      previous=progress;
      const u=progress??1;
      const textIndex=Math.min(lines.length-1,Math.floor(u*lines.length));
      lines.forEach((line,i)=>{
        const x=u*lines.length-i;
        // Manual readers can stop on any frame. Never crossfade two lines
        // in the same space, even at exact sentence boundaries.
        line.style.opacity=String(i===textIndex ? .84+.16*fade(x,0,.07):0);
        line.style.transform='translateY('+(1-fade(x,0,.08))*.14+'em)';
        line.setAttribute('aria-hidden',String(i!==textIndex));
      });
      if(chorus.length){
        // Compress the gaps. Pause on Turing, the lead-up to the festival, then Pear.
        const [turn]=cut(u,[[0,0],[.16,0],[.23,1],[.32,2],[.44,8],[.53,8],[.62,12],[.7,12],[.79,14],[.9,16],[1,16]]);
        const active=Math.round(turn);
        const person=chorus[active];
        const time=person.querySelector('time').textContent;
        const name=person.querySelector('small').textContent;
        if(headline.lastElementChild.textContent!==name){
          headline.firstElementChild.textContent=(active?'18':'17')+' · '+time;
          headline.lastElementChild.textContent=name;
        }
        headline.style.opacity=String(1-Math.abs(active-turn)*.58);
        for(const [i,row] of chorus.entries()){
          row.classList.toggle('current',i===active);
          row.style.opacity=String(.16+.84*fade(turn,i-1,i));
        }
      }
      if(rows.length)for(const [i,row] of rows.entries()){
        const x=u*rows.length-i;
        row.style.opacity=String((i===0?1:fade(x,-.21,.12))*(i===rows.length-1?1:1-.58*fade(x,.78,1.2)));
        row.style.transform='translateX('+(i===0?0:1-fade(x,-.24,.19))*1.25+'em)';
      }
      if(dancers.length){
        const reveal=progress===null?1:u*10;
        let order=0;
        dancers.forEach((glyph,index)=>{
          const col=Math.floor(index/4),row=index%4;
          const isName=glyph.classList.contains('paired');
          const i=isName?order++:0;
          // 8 pairs with a larger separation between pairs than within one.
          const step=(i%2===0?-1:1)*.157;
          const turn=fade(u,.72+.008*col,.945+.007*col);
          const theta=(col-4)*Math.PI/4+step+(1-turn)*.48;
          const x=3.5-col, y=(row-1.5)*1.25;
          const mix=progress===null?0:turn;
          glyph.style.transform='translate('+(x+(Math.sin(theta)*3.95-x)*mix)*100+'%, '+(y+(-Math.cos(theta)*3.95-y)*mix)*100+'%)';
          glyph.style.opacity=String(progress===null?1:isName ? .48+.52*fade(reveal,col-.13,col+.22):.45*(1-fade(u,.69,.8)));
          glyph.style.color=isName&&(progress===null||reveal>=col)?'#913d2d':'#2a342e';
        });
        calls.forEach((call,i)=>call.style.opacity=String(progress!==null&&i===textIndex?1:0));
      }
      if(quote){
        const [flower,jade]=cut(u,[[0,.48,.48],[.21,.48,.48],[.31,.2,1],[.46,.2,1],[.56,1,.2],[.68,1,.2],[.79,1,1],[1,1,1]]);
        quote.style.setProperty('--flower',flower);
        quote.style.setProperty('--jade',jade);
        quote.style.setProperty('--apart',1-fade(u,.08,.93));
      }
      if(picture){
        const [x,y,scale]=cut(u,details);
        picture.style.transform='scale('+scale+') translate('+(550-x)/11+'%,'+(550-y)/11+'%)';
      }
    };
    let detach;
    const activate=()=>{
      detach?.();
      detach=undefined;
      if(screen.matches)detach=follow(root,stage,({progress,travel})=>paint(progress>=1-.5/Math.max(1,travel)?1:progress));
      else paint(null);
    };
    screen.addEventListener('change',activate);
    activate();
  }
}
