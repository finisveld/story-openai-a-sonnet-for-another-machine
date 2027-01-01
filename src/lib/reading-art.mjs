// Each paragraph is a shot on the same timeline as its object. The object
// can continue past a rack focus or come back as a different detail later.
const composeSubject=(()=>{
  const scenes={
    almanac:'publication-year',
    desk:'after-the-fact return-work back-to-code renewal readers borrowed replays future-reader',
    lamps:'seventeen-rooms same-total',
    dial:'two-times ear-at-the-door five-seconds star-at-noon two-meetings cafe-duet',
    fold:'letter-address proofs two-letters collect-poems missing-thread dear-clothes two-desks translations',
    reeds:'river-swan two-summers',
    ferry:'eight-beats bronze-clock two-cranes last-print in-order ask-or-wait',
    branches:'one-hundred-fifty-nine',
    strings:'kindred-spirit festival two-voices silent-horn nineteen-seconds',
    bough:'pear-blossom little-jade',
    tea:'tea-for-two taste-the-year',
    leaves:'schoolhouse ages lesson fever teacher summer-school valley visitors aces lear',
    column:'memory-thread first-words dictionary after-the-dot',
    glyph:'facing-pages life-voice moon-shadow two-echoes characters',
    threshold:'three-replies heard fourth-answer',
    stitch:'one-stitch five-stitches eight-initials',
    ripple:'echo-on-the-lake other-side encounters year-twenty-five fourth-photograph year-77',
    pollen:'outer-ring fifteen-marks still-here cafe-painting',
    samples:'remaining-voice three-strips',
    press:'another-reader'
  };
  const figures=new Map(Object.entries(scenes).flatMap(([figure,ids])=>ids.split(' ').map(id=>[id,figure])));
  const changes={
    'two-times':'desk', 'two-letters':'bough', 'schoolhouse':'dial', 'seventeen-rooms':'desk',
    'other-side':'fold', 'year-twenty-five':'dial', 'fourth-photograph':'bough', 'same-total':'desk',
    'star-at-noon':'strings', 'two-meetings':'strings', 'moon-shadow':'strings','characters':'column',
    'cafe-painting':'dial', 'two-desks':'dial','two-summers':'fold','five-seconds':'fold',
    'nineteen-seconds':'dial', 'fever':'dial','replays':'column','summer-school':'fold',
    'back-to-code':'dial','ear-at-the-door':'strings', 'one-hundred-fifty-nine':'branches',
    'borrowed':'leaves','translations':'stitch', 'first-words':'leaves'
  };
  // Only the few canvases next to the playhead need a drawing buffer.
  const live=new Set();
  const pi=Math.PI,tau=pi*2;
  const jade='#174239',red='#9c351f',gold='#efc17f',paper='#fff1cc';
  const strokes={
    'life-voice':['餘生','餘聲'], 'moon-shadow':['月','影'], 'characters':['淚','雨'],
    'two-echoes':['餘生','餘聲'], 'facing-pages':['弯','弯']
  };
  return (root,action,groups,visit)=>{
    const {subject,takes:id}=root.dataset;
    const back=visit%2!==0;
    const words=groups.map(g=>g.map(el=>el.textContent).join(' '));
    const instants=words.map((s,line)=>({line,time:s.match(/\d\d:\d\d:\d\d/)?.[0]})).filter(e=>e.time);
    const records=id==='two-times'?['22:32:30','22:34:01','22:40:45']:instants.map(e=>e.time);
    const scene=(isShort&&id==='cafe-painting'?'dial':back&&changes[id])||figures.get(id)||'desk';
    const night=['windows','window','strings','boat'].includes(subject);
    const line=night?paper:jade,mark=night?gold:red;
    root.dataset.figure=scene;
    // Camera marks are in the coordinates of the plate, never the viewport.
    const cutaway=['lamps','desk','branches','column','threshold','ferry','dial','samples','press','glyph','leaves'];
    if(cutaway.includes(scene))root.dataset.ground='vellum';
    if((scene==='ripple'&&id==='encounters')||scene==='tea')root.dataset.detail='';
    const measured=['outer-ring','fifteen-marks'].includes(id);
    const dots=measured?all('.botanical .bloom[data-index]').map(el=>({
      x:48+Number(el.dataset.x)*404/1100,y:48+Number(el.dataset.y)*404/1100,
      text:el.querySelector('text').textContent,hue:el.classList.contains('rose')?red:jade
    })):[];
    if(dots.length){
      const ns='http://www.w3.org/2000/svg';
      const plate=document.createElementNS(ns,'svg');
      const use=document.createElementNS(ns,'use');
      plate.setAttribute('viewBox','-131 -131 1362 1362');
      plate.setAttribute('class','reading-watercolour');
      use.setAttribute('href','#gp-watercolour');
      plate.append(use);
      action.append(plate);
    }
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=1;
    action.append(canvas);
    const ctx=canvas.getContext('2d');
    if(!ctx)return ()=>{};
    const save=(x,y,angle,size,fn)=>{
      ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(size,size);fn();ctx.restore();
    };
    const pen=(colour,weight,alpha)=>{
      ctx.strokeStyle=colour;ctx.lineWidth=weight;ctx.globalAlpha=unit(alpha);
    };
    const curve=(points,colour=line,weight=.95,alpha=.7)=>{
      pen(colour,weight,alpha);
      ctx.beginPath();ctx.moveTo(...points[0]);
      for(const a of points.slice(1)){
        if(a.length===6)ctx.bezierCurveTo(...a);
        else if(a.length===4)ctx.quadraticCurveTo(...a);
        else ctx.lineTo(...a);
      }
      ctx.stroke();
    };
    const oval=(x,y,rx,ry,colour,alpha,weight=0,angle=0,start=0,end=tau)=>{
      if(!(rx>0&&ry>0))return;
      pen(colour,weight,alpha);
      ctx.beginPath();ctx.ellipse(x,y,rx,ry,angle,start,end);
      if(weight)ctx.stroke();else{ctx.fillStyle=colour;ctx.fill()}
    };
    const glow=(x,y,r,colour,alpha)=>{
      const shade=ctx.createRadialGradient(x,y,0,x,y,r);
      shade.addColorStop(0,colour);shade.addColorStop(1,'transparent');
      // Interpolate within the ink hue even at the edge of the wash.
      shade.addColorStop(.99,colour+'00');
      oval(x,y,r,r,shade,alpha);
    };
    const type=(text,x,y,size,colour,alpha,italic=false)=>{
      ctx.fillStyle=colour;ctx.globalAlpha=unit(alpha);
      const latin=/^[\x20-\x7e]+$/.test(text);
      ctx.font=(italic?'italic ':'')+size+'px '+(latin?'Georgia, "Times New Roman", serif':'"STKaiti", "KaiTi", "Kaiti SC", "Songti SC", "Noto Serif CJK SC", serif');
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(text,x,y);
    };
    const light=(x,y,r,a=1)=>{
      glow(x,y,r*9,mark,a*.27);glow(x,y,r*3,mark,a*.72);
      oval(x,y,r,r,night?'#fff6c6':red,a);
    };
    const rising=(t,a=0,b=1)=>glide((t-a)/(b-a));
    const press=root.dataset.figure==='press'?['.lead img','.letter-core img'].map(k=>$('#sonnet-reader '+k)):null;
    // The shutter is a function of position. A reverse seek cannot leave
    // writing or a trail of dots from the preceding exposure on the glass.
    let last='';
    return (u,pos,w,h)=>{
      const density=window.sonnetRasterScale||devicePixelRatio||1;
      const limit=window.sonnetRasterScale?Infinity:1170;
      const side=Math.round(Math.min(limit,Math.max(400,(w<=720?w*.87:Math.min(w*.49,h*.86))*density)));
      const key=[side,u,pos].join('/');
      if(canvas.width===side&&key===last&&(!press||press.every(p=>p?.naturalWidth)))return;
      last=key;
      live.delete(canvas);live.add(canvas);
      if(live.size>5){
        const old=live.values().next().value;
        live.delete(old);old.width=old.height=1;
      }
      if(canvas.width!==side)canvas.width=canvas.height=side;
      ctx.setTransform(side/500,0,0,side/500,0,0);ctx.clearRect(0,0,500,500);
      ctx.lineCap='round';ctx.lineJoin='round';
      const t=back?1-u:u;
      const slide=unit((pos+.25)/Math.max(1,groups.length-.5));
      const beat=(a,b)=>rising(u,a,b);
      const nearest=Math.max(0,instants.findLastIndex(e=>e.line<=pos+.35));
      const stamp=instants[nearest]?.time;
      const fountain=(x,y,size,direction)=>{
        for(let i=0;i<13;i++){
          const a=direction+i*2.39996,r=Math.sqrt(i/13)*size;
          oval(x+Math.cos(a)*r,y+Math.sin(a)*r,1.2,1.65,mark,.7,0,a);
        }
      };
      if(scene==='dial'||scene==='almanac'){
        const years=scene==='almanac';
        const n=years?77:60,scale=years?u:u*.87+.11;
        const at=years?u*77:scale*60;
        const cx=250,cy=244,r=171-14*t;
        oval(cx,cy,r,r,mark,.4,.8);
        oval(cx,cy,r+18,r+18,line,.29,.77);
        for(let i=0;i<n;i++){
          const k=tau*i/n-pi/2,lit=i<=at,z=i%5?8:21;
          const dx=Math.cos(k),dy=Math.sin(k);
          curve([[cx+dx*(r-z),cy+dy*(r-z)],[cx+dx*(r+11),cy+dy*(r+11)]],lit?mark:line,i%5?.84:1.7,lit?.8:.27);
        }
        const ang=at*tau/n-pi/2;
        light(cx+Math.cos(ang)*r,cy+Math.sin(ang)*r,4.6);
        if(years){
          type('1949',250,177,31,line,1-.73*u,true);
          type('77',249,255,112,mark,beat(.12,.63),true);
          type('2026',250,321,31,line,beat(.65,.91),true);
        }else if(records.length){
          const cursor=id==='two-times'?Math.min(2,Math.floor(u*2.95)):nearest;
          const earlier=records[cursor-1];
          if(earlier)type(earlier,250,181,24,line,.48,true);
          type(records[cursor],250,246,55,line,.96);
          curve([[167,290],[167+166*u,290]],mark,1.22,.82);
        }else{
          for(const [a,l] of [[ang,r-4],[ang*.13-2,r*.54]]){
            curve([[cx,cy],[cx+Math.cos(a)*l,cy+Math.sin(a)*l]],line,2,.77);
          }
          light(cx,cy,4);
        }
      }
      if(scene==='lamps'||scene==='threshold'){
        const lamps=scene==='lamps',n=lamps?16:3;
        const lit=lamps?Math.min(16,Math.max(0,u-.19)*21):Math.min(3,3.4*u);
        const home=lamps?85:124;
        for(let i=0;i<n;i++){
          const x=(lamps?109:126)+i%(lamps?4:3)*home+(lamps?i%4*9:0);
          const y=lamps?147+Math.floor(i/4)*86:248;
          const a=unit(lit-i);
          save(x,y,0,lamps?.69:1.18,()=>{
            for(const sign of [-1,1]){
              const dx=sign*35;
              curve([[dx,-45],[0,-45],[0,51],[dx,51],[dx,-45]],line,.75,.41);
              curve([[dx*.87,-39],[dx*.87,45],[0,45]],mark,1,.33);
              curve([[0,-33],[dx*.73,-33],[dx*.73,-12],[dx*.47,-12],[dx*.47,-23],[0,-23]],mark,.74,.44);
              curve([[0,-8],[dx*.87,-8]],mark,1,.5);
            }
            light(0,17,4.6,a);glow(0,21,68,mark,.36*a);
          });
        }
        if(lamps){
          light(250,58,4.2);
          curve([[222,82],[222,31],[278,31],[278,82],[222,82]],line,.81,.7);
          curve([[49,97],[452,97]],mark,1,.55);
          curve([[32,88],[120,99,362,99,468,88]],mark,1.35,.45);
        }
      }
      if(scene==='ferry'){
        const five=id==='bronze-clock'&&back;
        const count=five?5:8,now=unit(u*1.06)*count;
        for(let j=0;j<4;j++){
          const x=118+88*j;
          const leg=five?j:2*j;
          const lift=rising(now,leg,leg+1),land=rising(now,leg+1,leg+2);
          const y=389-140*(lift+land);
          for(const py of [109,249,389]){
            oval(x,py,31,31,mark,.38,1.1);
            oval(x,py,26,26,line,.29,.6);
          }
          curve([[x,141],[x,217]],mark,1,.48);
          curve([[x,281],[x,357]],mark,1,.48);
          glow(x,y,66,mark,.26);
          oval(x,y,29,29,night?'#132c25':'#f7e8c5',1);
          type('節日餐桌'[j],x,y,33,land>.99?mark:line,1);
        }
        for(let i=0;i<count;i++){
          const x=250+(i-(count-1)/2)*29;
          oval(x,451,2.35,2.35,mark,i<now?1:.22);
        }
      }
      if(scene==='branches'){
        // Grow from the root on the first reading, follow one fork back on the second.
        const branch=(x,y,d,length,depth,seed)=>{
          const f=rising((back?1-.6*u:.15+.85*u)*8,depth,depth+1);
          if(f===0)return;
          const a=x+Math.cos(d)*length*f,b=y-Math.sin(d)*length*f;
          curve([[x,y],[x+(a-x)*.24,y+(b-y)*.69,a,b]],seed?line:mark,Math.max(.6,3-depth*.37),seed?.45:.95);
          if(depth===6||f<1){light(a,b,seed?1.23:3.23);return}
          for(const sign of [-1,1]){
            const bend=sign*(.43-depth*.045);
            branch(a,b,d+bend,length*.856,depth+1,(seed||sign===1)?1:0);
          }
        };
        branch(250,445,pi/2,84,0,0);
      }
      if(scene==='fold'||scene==='desk'||scene==='samples'){
        const inquiry=id==='after-the-fact';
        const reveal=rising(pos,4.08,5);
        const folded=scene==='fold',proof=scene==='samples';
        const n=proof?3:2;
        const shift=beat(.18,.82);
        for(let i=n-1;i>=0;i--){
          const x=250+(i-(n-1)*.5)*(proof?78:38+98*shift);
          const y=248+(i-(n-1)*.5)*(proof?50:38+64*shift);
          const turn=(i-(n-1)*.5)*(.19+.21*shift)-.065;
          save(x,y,turn,proof?.79:.96,()=>{
            const a=folded?158:133+(inquiry&&i===0?22*reveal:0),b=folded?103:165-(inquiry&&i===0?58*reveal:0);
            ctx.globalAlpha=.98;
            const g=ctx.createLinearGradient(-a,-b,a,b);
            g.addColorStop(0,i?'#c6ae82':'#e4c998');g.addColorStop(.35,'#ffefce');g.addColorStop(1,i?'#dfcb9b':'#ebd3a6');
            ctx.fillStyle=g;ctx.shadowColor='#28160e4a';ctx.shadowOffsetY=6;ctx.shadowBlur=24;
            ctx.fillRect(-a,-b,a*2,b*2);ctx.shadowColor='transparent';
            if(folded||(inquiry&&i===0&&reveal>.5)){
              const lip=-b+181*(1-shift*.46);
              curve([[-a,b],[0,-18],[a,b]],'#8c6b40',.88,.78);
              curve([[-a,-b],[0,lip],[a,-b]],'#6f5131',1.37,.77);
              ctx.fillStyle=g;ctx.fill();
              oval(0,lip,14,14,red,.89);oval(0,lip,11,11,'#f5c079',.8,.95);
              if(stamp&&i===0)type(stamp,0,b-23,16,jade,shift);
            }else{
              const seed=proof?['花','兒']:null;
              curve([[-109,-139],[109,-139],[109,139],[-109,139],[-109,-139]],red,.63,.69);
              if(seed)type(seed.join(''),0,-80,50,jade,.83);
              if(!proof&&i===0&&stamp)type(stamp,0,-87,32,jade,.87,true);
              if(inquiry&&i===0)type('EIM-1',0,-80,39,jade,rising(pos,.48,1.64));
              const lines=proof?8:12;
              for(let j=0;j<lines;j++){
                const py=(!proof&&!(i===0&&(stamp||inquiry))?-104:-34)+j*(proof?18:13);
                const len=125+52*Math.cos(j*.83+i);
                const emphasis=j===Math.min(lines-1,Math.floor(lines*u));
                if(inquiry&&i===1){
                  ctx.setLineDash([3,5]);
                  curve([[-85,py],[-85+len,py]],jade,1,.26*(1-rising(pos,3,4)));
                  ctx.setLineDash([]);
                  continue;
                }
                curve([[-85,py],[-85+len,py]],emphasis?red:jade,emphasis?3.2:1.17,emphasis?.81:.36);
              }
              oval(79,111,14,14,red,.72,2.2);
              fountain(79,111,11,pi);
            }
          });
        }
      }
      if(scene==='glyph'){
        const [first,second]=strokes[id],common=first.length===2&&first[0]===second[0];
        const ink=beat(.36,.6);
        const px=common?311:250;
        if(common)type(first[0],182,242,138,line,.9);
        type(first.at(-1),px,242,147,line,1-ink);
        if(id==='facing-pages'){
          type(first,192,242,129,line,ink);
          type(second,312,242,129,mark,ink);
        }else type(second.at(-1),px,242,147,mark,ink);
        oval(px,242,101+9*t,103,mark,.66,1.1,-.15,-pi*.31,-pi*.31+tau*(.08+.88*u));
      }
      if(scene==='strings'){
        const two=id==='two-meetings'||id==='moon-shadow'||id==='star-at-noon';
        if(two){
          for(const sign of [1,-1]){
            const x=250+sign*(117-68*u);
            glow(x,152,80,paper,.29);
            oval(x,152,41,41,sign>0?paper:gold,.94);
          }
        }
        for(let j=0;j<7;j++){
          const y=(two?254:174)+23*j,head=(back?1-u:u)*406+47;
          const focus=unit(1-Math.abs(slide*6-j)/2);
          const amp=(4+13*focus)*Math.sin(pi*(u*4-j*.15));
          const pts=[];
          for(let a=0;a<=100;a++){
            const x=28+4.44*a;
            const wave=Math.exp(-Math.pow((x-head)/82,2))*Math.sin((x-head)/24);
            pts.push([x,y+amp*wave]);
          }
          curve(pts,focus>.5?paper:mark,.76+.58*focus,.56+.39*focus);
          if(focus>.3)light(head,y,focus*3,focus);
        }
        if(id==='kindred-spirit'&&back)type('知音',250,103,53,paper,beat(.1,.6));
      }
      if(scene==='leaves'||scene==='column'){
        const columns=scene==='column';
        const n=columns?17:id==='valley'?9:5;
        const dark=night?paper:jade;
        if(!columns)curve([[64,362],[145,373,366,373,436,362]],mark,1,.68);
        for(let j=0;j<n;j++){
          const dx=(j-(n-1)/2)*345/n;
          const focus=unit(1-Math.abs(j-(n-1)*t)/(columns?3:1.35));
          const height=columns?260:212+65*focus;
          save(250+dx,242+(columns?0:-focus*22),columns?0:dx*.0009,1,()=>{
            if(!columns){
              const a=125/n;
              curve([[-a,-height/2],[a,-height/2],[a,height/2],[-a,height/2],[-a,-height/2]],dark,1.04,.36+.41*focus);
              for(const side of [-1,1])oval(0,(height/2-16)*side,3,3,dark,.6);
            }
            for(let k=0;k<14;k++){
              const alpha=(.22+.48*focus)*(.71+.28*Math.cos(j*23+k*7));
              const x=columns?3.8:9,y=(k-6)*height*.048;
              if(j%3&&k>11)continue;
              curve([[-x,y],[x,y]],focus>.56?mark:dark,columns?2:3,alpha);
            }
            if(focus>.25)light(0,-height/2-17,3.3,focus);
          });
        }
      }
      if(scene==='ripple'||scene==='reeds'){
        const pair=id==='encounters',x=pair?250:back?269:194;
        const y=pair?244:scene==='reeds'?342:322;
        const circles=pair?3:4;
        for(let j=0;j<circles;j++){
          const z=j+1+u*.69;
          const r=pair?z*40:28*z;
          oval(x,y,r,pair?r:r*.21,mark,.82-j*.135,1.34-j*.17);
        }
        const flight=pair?beat(.33,.86):u;
        const dx=flight*(pair?73:91);
        if(pair)oval(x+dx,y,57,57,gold,flight*.96,3.6);
        light(x-dx,y,4.5);light(x+dx,y,4.5);
        if(!pair)for(let j=0;j<16;j++){
          const a=j*.31+u;
          const lx=x+Math.cos(a)*5,ly=y+7+j*2.7;
          curve([[lx-3-j*.5,ly],[lx+6+j*.32,ly]],mark,.84,.61-j*.033);
        }
      }
      if(scene==='pollen'){
        if(dots.length){
          const scan=unit((u-.08)*1.21)*dots.length;
          for(const [i,dot] of dots.entries()){
            const ink=rising(scan,i-.74,i+.22);
            const focus=unit(1-Math.abs(i-scan));
            const {x,y,text,hue}=dot;
            const distance=Math.hypot(x-250,y-250);
            if(focus>.01&&id==='outer-ring'){
              oval(250,250,distance,distance,hue,focus*.52,.9);
              curve([[250,250],[x,y]],hue,1,focus*.65);
            }
            const showLetter=id==='fifteen-marks'||i<2||back;
            const radius=showLetter?15+focus*5:5;
            oval(x,y,radius,radius,paper,ink);
            oval(x,y,radius,radius,hue,ink,1);
            if(showLetter)type(text,x,y,18+focus*6,hue,ink);
            else oval(x,y,3,3,hue,ink);
          }
        }else{
          for(let i=0;i<7;i++){
            const a=-pi/2+i*tau/7,r=118+t*19;
            const x=245+Math.cos(a)*r,y=242+Math.sin(a)*r;
            const open=rising(u*7,i-.75,i+.36);
            oval(x,y,36+9*open,12,paper,.28+.53*open,0,a);
            oval(x,y,36+9*open,12,red,.4,.85,a);
          }
        }
      }
      if(scene==='tea'||scene==='bough'){
        if(scene==='tea'){
          const bowl=(x,y,s)=>{
            save(x,y,0,s,()=>{
              for(let j=0;j<4;j++){
                const dx=j*8-14,dy=-135-j*9-u*28;
                curve([[dx,0],[dx-56*t,-69,dx+44*t,-109,dx,dy]],paper,2,.7);
              }
              curve([[-70,0],[-59,54,-25,52],[25,52],[59,54,70,0]],jade,1.9,.94);
              ctx.fillStyle='#fff2d6';ctx.fill();
              oval(0,0,70,14,paper,.95);oval(0,0,70,14,jade,.88,1.7);
              oval(0,2,60,9,'#af6c26',.74);
              oval(0,55,25,3,jade,.87,1.5);
              oval(0,55,79,7,jade,.28,1.4);
              for(let j=0;j<13;j++)oval((j-6)*8,23+Math.cos(j*.51)*2,1.4,1.8,jade,.62);
            });
          };
          bowl(336,224,.95);bowl(79+94*u,314,1.15);
        }else{
          for(let i=0;i<5;i++){
            const a=i*1.85+u*4,v=(u+.1)*.75;
            const x=91+i*62+Math.sin(a)*35,y=41+v*359+26*Math.cos(a);
            oval(x,y,12,6,paper,.92,0,a);
            oval(x,y,12,6,red,.38,.74,a);
          }
        }
      }
      if(scene==='stitch'){
        const n=id==='eight-initials'?8:id==='one-stitch'?1:5;
        for(let j=0;j<40;j++){
          const y=185+j*3.2;
          curve([[20,y],[105,y-73,359,y+112,480,y-12]],jade,.53,.27);
        }
        for(let j=0;j<n;j++){
          const v=(j+.5)/n;
          const x=20*(1-v)**3+315*v*(1-v)**2+1077*v*v*(1-v)+480*v**3;
          const y=246-219*v*(1-v)**2+336*v*v*(1-v)-12*v**3;
          const q=rising(u*n,j-.05,j+.78);
          oval(x,y,3.3,2.5,jade,.88);
          const ex=x+22*q,ey=y-20*q;
          if(q>0){
            curve([[x,y],[x+11*q,y-56*q*(1-q),ex,ey]],red,3.2,.96);
            oval(ex,ey,2.2,2,jade,.84);
          }
          if(q>0&&q<1){
            curve([[ex,ey],[ex+61,ey-62]],jade,1.76,1);
            oval(ex,ey,5,2,red,.92,1.4,-.79);
          }
        }
      }
      if(press){
        for(const [i,art]of press.entries()){
          if(!art?.naturalWidth)continue;
          const q=i?beat(.19,.83):1-.53*beat(.31,1);
          ctx.globalAlpha=q;ctx.globalCompositeOperation='multiply';
          const size=309,ratio=art.naturalHeight/art.naturalWidth;
          const h=Math.min(size,size*ratio);
          const w=h/ratio;
          ctx.drawImage(art,(i?303:193)-w/2,(i?312:190)-h/2,w,h);
          ctx.globalCompositeOperation='source-over';
        }
      }
    };
  };
})();
