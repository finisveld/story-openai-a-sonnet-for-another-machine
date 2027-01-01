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
  for (const root of all('.name-letter')) {
    const stage=root.querySelector('.name-plate');
    const lines=[...root.querySelectorAll('.name-lines p')];
    const rows=[...root.querySelectorAll('.name-slips li')];
    const chorus=[...root.querySelectorAll('.name-voices li')];
    const headline=root.querySelector('.name-first');
    const dancers=[...root.querySelectorAll('.name-letterform')];
    const calls=[...root.querySelectorAll('.name-calls span')];
    const quote=root.querySelector('.name-summary');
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
  // During the natural one-screen gap, keep the outgoing subject in place
  // and expose the incoming stage over it. The page keeps all native scrolling.
  const tea=$('[data-motion="teahouse"]');
  const card=$('[data-motion="cafeinvite"]');
  const water=$('[data-motion="petalread"]');
  const dial=$('[data-motion="cafeclock"]');
  const orchard=card.querySelector('.ca-orchard');
  const teaCaption=tea.querySelector('.tw-caption');
  const guests=[...card.querySelectorAll('.ca-guests > *, .ca-many')];
  const plate=water.firstElementChild;
  const original=water.querySelector('.original img');
  const secondCall=water.querySelector('.name-lines em');
  const px=n=>n+'px';
  function direct(root,receive,release,draw) {
    const stage=root.firstElementChild;
    let detach;
    const activate=()=>{
      detach?.();
      if(!screen.matches){
        pinStage(root,stage);
        stage.removeAttribute('style');
        return;
      }
      detach=follow(root,stage,frame=>{
        const {top,travel,height}=frame;
        const enter=receive?Math.max(0,Math.min(1,top/height)):0;
        const exit=release?Math.max(0,Math.min(1,(-top-travel)/height)):0;
        if(receive){
          expose(root,stage,frame);
          stage.style.opacity=1-fade(enter,0,1);
          stage.style.pointerEvents=enter>.5?'none':'';
        }
        draw?.(frame,enter,exit);
      });
    };
    activate();
    screen.addEventListener('change',activate);
  }
  function captions(root) {
    const lines=[...root.querySelectorAll('p[data-at]')];
    const beats=lines.map(line=>Number(line.dataset.at));
    const ends=lines.map((line,i)=>Number(line.dataset.until??beats[i+1]));
    return (u,exit)=>{
      const active=beats.findLastIndex(at=>u>=at);
      lines.forEach((line,i)=>{
        const entering=i===0?1:fade(u,beats[i],beats[i]+.017);
        const leaving=i===beats.length-1?fade(exit,0,.46):fade(u,ends[i]-.017,ends[i]);
        const opacity=.04+.96*entering*(1-leaving);
        line.style.opacity=i===active?opacity:0;
        line.setAttribute('aria-hidden',String(i!==active));
      });
    };
  }
  const inviteText=captions(card);
  const waterText=captions(water);
  function invite({width:w,height:h,progress:u},enter,exit){
    // The two birds take the places of the two cups, then recede to let in
    // the other guests. Leave on the pale bloom below the branch.
    const portrait=w<=h;
    const [x,y,z,sx,sy]=cut(u,[
      [0,.755,.17,2.46,.5,portrait ? .245 : .345],
      [.125,.755,.17,2.29,.5,portrait ? .255 : .325],
      [.292,.755,.17,portrait?1.98:1.21,portrait ? .5 : .74,portrait ? .16 : .215],
      [.555,.755,.17,portrait?1.93:1.13,portrait ? .5 : .755,portrait ? .15 : .19],
      [.775,.702,.369,portrait?2.38:1.51,portrait ? .5 : .76,portrait ? .22 : .368],
      [1,.633,.532,portrait?2.64:2.14,portrait ? .52 : .76,portrait ? .226 : .432]
    ]);
    const zoom=z+.2*enter;
    orchard.style.transform='translate('+px(w*(sx-zoom*x))+','+px(h*sy-w*zoom*y*.5)+') scale('+zoom+')';
    card.firstElementChild.style.setProperty('--two',1-fade(u,.002,.145));
    card.firstElementChild.style.setProperty('--dusk',fade(u,.774,.832));
    guests.forEach((node,i)=>{
      const t=[.21,.246,.279,.32,.361][i];
      node.style.opacity=fade(u,t,t+.032);
    });
    inviteText(u,exit);
  }
  function compose({width:w,height:h,progress:u},enter,exit) {
    const portrait=w<=h;
    // The original measures 1100 x 1100. The observations at (404,596),
    // (735,632) and (956,850) follow the archived plate in that order.
    // x, y in the painting, frame width in screens, sight line on screen,
    // exposure, bright-field radius, vignette density.
    const dialWidth=portrait?Math.min(.82*w,.46*h):Math.min(.51*w,.82*h);
    const size=portrait?w:h;
    const [x,y,zoom,sx,sy,light,field,shade]=cut(u,[
      [0,458,320,2.22,.68,.4,.22,.51,.85],
      [.095,447,442,1.88,.58,.34,.52,.58,.92],
      [.17,404,570,1.74,.33,.47,.85,.49,1],
      [.26,404,596,2.43,.32,.48,1,.44,1],
      [.316,413,588,2.32,.32,.48,1,.47,1],
      [.405,735,632,2.34,.68,.49,1,.43,1],
      [.456,725,624,2.23,.68,.49,1,.45,1],
      [.526,568,612,1.86,.5,.41,1,.57,.89],
      [.585,568,605,1.73,.5,.41,1,.59,.87],
      [.658,891,794,2.12,.64,.46,1,.5,.95],
      [.73,956,850,3.37,.658,.48,1,.47,.97],
      [.755,949,843,3.25,.658,.48,1,.47,.89],
      [.846,550,550,1.08,.29,.5,1,.61,.4],
      [.921,550,550,dialWidth*450/520/size,.29,.5,1,.69,0],
      [1,550,550,dialWidth*450/520/size,.29,.5,1,.69,0]
    ]);
    const align=fade(u,.755,.921);
    const anchorX=portrait?w*(.5+.27*(sx-.5)*(1-align)):sx*w;
    const anchorY=portrait?h*(.28+.17*(sy-.5)*(1-align)):sy*h;
    const side=zoom*size;
    const left=anchorX-side*x/1100, upper=anchorY-side*y/1100;
    original.style.transform='translate('+px(left)+','+px(upper)+') scale('+side/w+')';
    original.style.opacity=light;
    plate.style.setProperty('--sight',px(anchorX)+' '+px(anchorY));
    plate.style.setProperty('--field',px(size*field));
    plate.style.setProperty('--shade',shade);
    plate.style.setProperty('--called',fade(u,.061,.079));
    const second=fade(u,.024,.062);
    secondCall.style.opacity=second;
    secondCall.style.transform='translateX('+(1-second)*.12+'em)';
    waterText(u,exit);
  }
  direct(tea,false,true,(frame,enter,exit)=>{teaCaption.style.opacity=1-fade(exit,0,.44)});
  direct(card,true,true,invite);
  direct(water,true,true,compose);
  direct(dial,true,false);
  screen.addEventListener('change',()=>{
    if(screen.matches)return;
    for(const node of [original,secondCall,orchard,teaCaption,...guests])node.removeAttribute('style');
    for(const line of all('.ca-invite p[data-at], .water-portrait p[data-at]')){
      line.removeAttribute('style');
      line.removeAttribute('aria-hidden');
    }
  });
}
