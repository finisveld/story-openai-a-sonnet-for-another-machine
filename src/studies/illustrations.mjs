import {ease} from './catalogue.mjs';

// Coordinates are in a 640 by 540 print. No frame depends on a previous
// draw. The typeset lines and the diagrams are illustrations, not facsimiles.
const ink='#192f2d', stone='#396661', pale='#91aaa0', lake='#234464';
const cinnabar='#992e21', ochre='#ad732e', gold='#d6ac67', paper='#f5ecd5', silk='#dbc9a2';
const {PI,sin,cos}=Math;
const repeat=(n,draw)=>{for(let i=0;i<n;i++)draw(i)};
const rnd=i=>.5+.5*sin(i*713.13+8.8*cos(i*3.85));

export function paintStudy(ctx,id,x){
  const {width,height}=ctx.canvas;
  ctx.save();
  ctx.clearRect(0,0,width,height);
  ctx.scale(width/640,height/540);
  ctx.lineJoin='round';
  ctx.lineCap='round';
  function group(dx,dy,angle,scale,alpha,draw){
    if(alpha<=0||scale<=0)return;
    ctx.save();ctx.translate(dx,dy);ctx.rotate(angle);
    ctx.scale(scale,scale);ctx.globalAlpha*=alpha;
    draw();ctx.restore();
  }
  function mark(p,fill,stroke,size=1){
    if(fill){ctx.fillStyle=fill;ctx.fill(p)}
    if(stroke){ctx.lineWidth=size;ctx.strokeStyle=stroke;ctx.stroke(p)}
  }
  function path(d,fill,stroke,size){mark(new Path2D(d),fill,stroke,size)}
  function oval(a,b,w,h,fill,edge,size,tilt=0){
    const p=new Path2D();p.ellipse(a,b,w,h,tilt,0,2*PI);mark(p,fill,edge,size);
  }
  function box(a,b,w,h,fill,edge,size,corner=0){
    const p=new Path2D();p.roundRect(a,b,w,h,corner);mark(p,fill,edge,size);
  }
  function line(a,b,z,q,colour=ink,size=.9){path('M'+a+' '+b+'L'+z+' '+q,null,colour,size)}
  function type(str,px,py,size,tint=ink,italic=true){
    ctx.font=(italic?'italic ':'')+size+'px "Times New Roman",serif';
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=tint;ctx.fillText(str,px,py);
  }
  function stamp(a,b,r,alpha=1){
    group(a,b,-.07,r/23,alpha,()=>{
      oval(0,0,23,23,cinnabar);oval(0,0,20,20,null,silk,1);
      repeat(8,i=>oval(0,0,15,4,null,silk,.65,i*PI/8));
      oval(0,0,4,4,gold);
    });
  }
  function sheet(w,h,border=true){
    box(-w/2+2,-h/2+7,w,h,'#422f1222');
    box(-w/2,-h/2,w,h,paper,'#a48553',1.1);
    if(border)box(9-w/2,9-h/2,w-18,h-18,null,'#ac813b99',.75);
  }
  function print(a,b,w,n,spacing=12,colour=ink){
    repeat(n,j=>{
      const pieces=j%5===4?4:7;
      repeat(pieces,k=>{
        const y=b+j*spacing,z=a+k*w/7;
        line(z,y,z+(.53+.41*rnd(k+j*7))*w/7,y,colour,1.6);
        line(z,y+2.4,z+(.55+.32*rnd(k+j*7))*w/7,y+2.4,colour,.4);
      });
    });
  }
  function flower(a,b,r,tint){
    group(a,b,.14,r/58,1,()=>{
      repeat(4,k=>repeat(5,j=>group(0,0,j*2*PI/5+.64*k,1-k*.212,1,()=>{
        path('M 0 0 Q -63 -35 -19 -55 Q -5 -61 3 -54 Q 35 -63 29 -26 Q 26 -9 0 0',tint,paper,1.35);
        repeat(9,m=>path('M0 0 Q'+(m*5-22)+' -18 '+(m*5-24)+' '+(-39-7*sin(m*.42)),null,'#f9d59668',.66));
      })));
      repeat(12,j=>oval(7*cos(j*PI/6),7*sin(j*PI/6),1.5,2,gold));
    });
  }
  const a=ease(x,.08,.37),b=ease(x,.31,.67),c=ease(x,.57,.86),d=ease(x,.80,1);
  const pivot=()=>group(320,265,0,1,1,()=>{
    // Two interruptions in one field. Corrected marks stay visible in
    // the gutter while the ownership of the vow changes by one letter.
    group(0,10-25*a,-.048+.062*b,1+.06*c,1,()=>{
      sheet(400,374);
      repeat(11,i=>{
        const q=ease(x,.017*i,.017*i+.15);
        const y=-139+17*i;
        print(-146,y,293,1,13,i%2?stone:ink);
        oval(-153+24*i+q*(286-24*i),y,5.6,5.6,paper,cinnabar,1.75);
      });
      line(-154,67,154,67,ochre);
      group(0,111-17*c,0,1,a,()=>type('OURS.',0,0,48,ink));
      group(0,146,0,1,c,()=>type('YOURS.',0,0,40,cinnabar));
      stamp(-155,133,20,b);
    });
  });
  function wool(){
    // Two bundles share one run of thread, but take up the wash at
    // different rates. The fine individual filaments stay visible.
    const ox=319+21*(a-c);
    group(ox,260,-.04+.09*b,1+.09*c,1,()=>{
      repeat(2,k=>{
        const sign=k?1:-1;
        const q=k?ease(x,.38,.96):ease(x,.24,.70);
        const tone=k?lake:cinnabar;
        group(sign*(102+27*c),-2-29*c,sign*(.18+.11*q),1,1,()=>{
          for(let j=0;j<76;j++){
            const wave=j*1.47;
            const r=54+20*cos(wave),h=149+18*sin(wave);
            const center=9*sin(wave*2+x*3);
            const y=12*cos(wave);
            const shade=ctx.createLinearGradient(0,-171,0,167);
            shade.addColorStop(0,q>.98?tone:j%3?ochre:silk);
            shade.addColorStop(Math.max(0,.98-q),j%3?ochre:silk);
            shade.addColorStop(Math.min(1,1-q+.07),j%4?tone:gold);
            shade.addColorStop(1,tone);
            oval(center,y,r,h,null,shade,j%4?1.45:.7,.19*sin(wave+.62*x));
          }
          repeat(17,j=>path('M-65 '+(j-5)+' Q0 '+(j+14)+' 66 '+(j+1),null,j%3?ink:gold,1.8));
          group(14,65,sign*-.24,1,1-d,()=>{sheet(73,91);type('182',0,2,27,tone)});
        });
        repeat(4,j=>path('M0 -172 Q'+sign*75+' -235 '+sign*107+' -135',null,j?ochre:tone,j?.6:4));
        for(let j=0;j<8;j++){
          const v=(x*1.65+j/8)%1;
          oval(sign*(100+17*sin(j)),173-68*v,2.4,4,tone);
        }
      });
      repeat(7,i=>oval(0,179+i*7,215-i*10,16,null,i%2?stone:ochre,.85));
    });
  }
  function proof(){
    group(322,265,-.045+.045*b,1+.04*a,1,()=>{
      sheet(302,379);type('Q. E. D.',0,-125,41);
      print(-111,-79,226,9,11,stone);
      line(-110,42,110,42,ochre);print(-110,66,219,3,14);
      repeat(17,i=>group((i%2?1:-1)*(164+42*rnd(i))*(1-c),-162+i*18+43*c,(rnd(i)-.5)*.31,1,ease(x,.18+i*.028,.24+i*.028)*(1-c),()=>{
        sheet(97,42,false);type(String(i+1),-31,1,17,cinnabar);print(-11,-6,47,3,6);
      }));
      group(0,120,0,1,c,()=>{
        path('M-82 20l9 -10 9 10 M15 20l9 -10 9 10',null,cinnabar,1.7);
        line(-85,3,-37,3,cinnabar,5);line(7,3,80,3,cinnabar,5);
        type('+ 2',0,39,22,cinnabar);
      });
    });
  }
  function gift(){
    group(329,268,0,1+.055*x,1,()=>{
      group(77-44*c,1,-.048,1,1,()=>{
        sheet(290,372);print(-108,-117,221,7,11);print(-108,49,221,8,11);
        line(-108,-143,105,-143,stone,2);
      });
      group(-118-42*c,0,-.20,1,1-.85*c,()=>{
        sheet(201,326);
        repeat(6,j=>print(-64,-126+j*44,128,4,7,j===3?cinnabar:stone));
      });
      for(const [i,py] of [-141,0,141].entries()){
        const q=ease(x,.27+i*.074,.69+i*.074);
        group(-117+q*(179-34*c),-93+92*i+q*(py+93-i*92)-70*sin(PI*q),-.2+.15*q,.87+q*.13,q,()=>{
          const length=i===1?172:81;
          box(-length/2-5,-16,length+12,i===1?50:21,paper);
          print(-length/2,-9,length,i===1?4:1,11,cinnabar);
        });
      }
    });
  }
  function rosarium(){
    group(317,262,-.05,1+.05*b,1,()=>{
      group(-102,-20,-.22+.22*a,1,1,()=>{sheet(213,274);type('Rose',0,-71,40);print(-70,-25,143,9,12,stone)});
      group(115,6,.19-.19*a,1,1,()=>{sheet(213,274);type('Alice',0,-71,40);print(-70,-25,143,9,12,stone)});
      for(let j=0;j<2;j++){
        const side=j?-1:1;
        const q=ease(x,.08+.22*j,.60+.18*j);
        group((q-.5)*313*side,-139-77*sin(q*PI)+198*j,0,1,1,()=>flower(0,0,22+q*12,j?stone:cinnabar));
      }
      repeat(8,i=>group(0,0,0,1,a,()=>path('M-140 '+(40+i*2)+' Q -20 '+(-100+i*12)+' 137 '+(60-i),null,i%3?ochre:cinnabar,1)));
      group(0,2,0,1,c,()=>{flower(0,0,66,cinnabar);type('Rosarium',0,189,44)});
    });
  }
  function wonder(){
    group(322,249,-.054+.05*c,.95+.08*x,1,()=>{
      const w=211;
      for(let i=0;i<6;i++){
        const q=ease(x,.21+i*.035,.48+i*.035);
        group(q*w*.52,-2*i,.018*i,1,q,()=>sheet(w,298));
      }
      group(-101*b,0,-.04,.99,1,()=>{
        sheet(218,303);flower(0,-59,57,cinnabar);
        print(-54,25,108,5,14,stone);
      });
      group(113,2,0,1,c,()=>{
        line(-99,-146,-99,142,ochre,2);
        type('5 – 8 %',0,-11,41,cinnabar);
        line(-62,20,62,20,gold);
      });
      repeat(20,i=>line(-175+i*18,199,-175+i*18,211,i<2?cinnabar:stone,i?1:3));
    });
  }
  function poker(){
    group(320,294,-.065,1,1,()=>{
      repeat(12,i=>{
        const q=ease(x,.08+.018*i,.28+.019*i);
        const turn=(i-5.5)*.159*q;
        group(234*sin(turn),-230*cos(turn)+211,turn,.95,1,()=>{
          sheet(130,221);type((i+1)+'',0,-72,28,i===7?cinnabar:ink);
          print(-39,-40,80,14,8,i===7?cinnabar:stone);
        });
      });
      for(const sign of [-1,1]){
        group(sign*(51+58*b),-13+b*69,sign*(.17+.12*b),1,1,()=>{
          sheet(142,201);type('A',-41,-59,31,sign===1?cinnabar:ink);
          type(sign===1?'♥':'♠',0,11,68,sign===1?cinnabar:ink,false);
        });
      }
      group(0,105*(1-c),.09,1,c,()=>{
        sheet(327,111);type('Play me again.',0,0,39,ink);
        stamp(131,35,23,d);
      });
    });
  }
  function creator(){
    group(317,269,.08-.09*x,.96,1,()=>{
      sheet(392,303);
      const sun=ctx.createRadialGradient(-18,-49,10,0,0,160);
      sun.addColorStop(0,'#54868b');sun.addColorStop(1,'#102d36');
      oval(0,-2,133,133,sun,ochre,2);
      repeat(77,j=>{
        const r=115*Math.sqrt(rnd(j+8)),t=j*2.4+x*.39;
        const dx=r*cos(t),dy=r*sin(t),size=(1+cos(j+7*x))*.94;
        oval(dx,dy,size,size,paper);
      });
      oval(40-56*a,-43+46*c,39,39,paper);
      group(40-56*a,-43+46*c,.41,1,a,()=>flower(0,1,32,cinnabar));
      group(89,-41+47*a,-.24,.93,1,()=>{
        path('M -219 196 C -175 132 -36 143 14 -72',null,gold,1.6);
        repeat(10,j=>oval(-179+23*j-2*j*j*.2,167-j*j*1.4,21,5,j%2?stone:gold,paper,.3,j%2?-.7:.2));
      });
      group(134,-156+108*c,0,1,b,()=>{
        path('M-14 -150h28v270l-14 -22 -14 22z',cinnabar,ochre);
        line(0,-140,0,86,gold,1.4);stamp(0,64,24);
      });
      group(42,153-12*d,-.13,1,c,()=>{sheet(214,60,false);print(-76,-12,152,3,10)});
    });
  }
  function evaluation(){
    group(320,270,0,1,1,()=>{
      const reveal=ease(x,.585,.675);
      const rise=ease(x,.69,.84);
      repeat(5,i=>group(0,0,-.11+i*.068-.06*b,1,1,()=>{
        sheet(300,330);
        if(i===4)group(0,0,0,1,1-a,()=>print(-110,-121,223,18,13,stone));
      }));
      group(0,0,0,1,1-reveal,()=>{
        oval(0,0,112,112,paper,ochre);
        repeat(60,i=>group(0,0,i*PI/30,1,1,()=>line(0,-109,0,-(i%5?104:97),i/60<2*x?cinnabar:ink,1.4)));
        group(0,0,.8+x*10.2,1,1,()=>line(0,12,0,-81,ink,2));
        group(0,0,0,1,a,()=>{
          oval(0,0,69,69,paper);
          type('I',0,4,103,stone);
          repeat(5,i=>line(-50,i*13-30,41,i*13-29,'#efe3ce',1+i*2));
        });
      });
      group(0,-74*rise,0,1-.26*rise,reveal,()=>type('0.18',0,0,96,cinnabar,false));
      group(0,29,0,1,rise,()=>{
        repeat(3,i=>{box(-96,-24+32*i,12,12,null,stone);print(-67,-23+32*i,154,2,7)});
      });
    });
  }
  function pebble(){
    group(316,270,0,1,1,()=>{
      const cut=ease(x,.51,.92);
      group(-92*cut,-55*cut,-.04,.96-cut*.25,1-.87*cut,()=>{
        for(let i=0;i<43;i++){
          const z=i*9-189;
          line(z,-158,z,158,i%4?stone:ochre,i%2?1:1.7);
        }
        for(let i=0;i<66;i++){
          const q=ease(x,i*.008,i*.008+.045);
          if(!q)continue;
          group(0,-137+i*4.2,0,1,q,()=>{
            const z=sin(i*.082)*24;
            const tone=i<22?lake:i<44?stone:cinnabar;
            path('M-190 0 C -64 '+z+' -61 '+(-71+z)+' 0 '+(-z)+' S103 '+(-43-z)+' 190 0',null,i%6?tone:gold,2.4);
          });
        }
        for(const sign of [-1,1]){
          line(-218,sign*163,218,sign*163,ink,12);
          line(-213,sign*161,213,sign*161,gold);
          line(204*sign,-194,204*sign,199,ink,8);
        }
        const u=Math.min(1,x/.58);
        group(138*sin(PI*6*u),-145+290*u,.07*cos(PI*6*u),1,1,()=>{
          path('M -69 0Q -20 -29 69 0Q 20 30 -69 0Z',ochre,ink,1.35);
          oval(-4,1,29,8,silk,ink);repeat(9,i=>line(i*5-23,-5,i*5-23,6,cinnabar));
        });
      });
      group(100-75*d,138-111*c,-.25+.21*c,.38+c*.7,cut,()=>{
        const wash=ctx.createLinearGradient(-45,-63,0,80);
        wash.addColorStop(0,pale);wash.addColorStop(.7,stone);wash.addColorStop(1,ink);
        path('M -116 34 C -159 -28 -37 -80 13 -82 C 73 -85 136 -33 119 23 Q96 90 -1 84 Q -95 83 -116 34 Z',wash,ink,1.7);
        repeat(13,i=>path('M-106 '+(i*3)+' Q-77 '+(-21+i*3)+' 2 '+(-69+i*4),null,'#e9d6ad80',.8));
        type('pebble',9,14,56,paper);
      });
    });
  }
  function loveNote(){
    group(319,264,-.06+.06*c,1,1,()=>{
      group(0,32*b,0,1,1,()=>{
        sheet(383,232,false);
        path('M-191 -116 L0 20 L191 -116',silk,ochre);
        stamp(0,17,28,1-b);
      });
      repeat(3,i=>group((i-1)*(123+38*a),-132*a+29*i,-.43+i*.33,.9,a*(1-c),()=>{
        oval(0,0,44,44,'#faf3dfbf',ink,4);
        oval(0,0,39,39,null,ochre);line(32,32,82,82,ink,8);
      }));
      for(const sign of [-1,1]){
        const q=sign===-1?b:c;
        group(0,sign*(60+28*d),sign*.057,1,q,()=>{
          sheet(337,95);print(-122,-19,241,4,12,sign<0?stone:cinnabar);
          stamp(131,27,17,d);
        });
      }
      group(0,0,0,1,b,()=>path('M-85 -62Q-133 6 0 -4T86 68',null,cinnabar,2.1));
    });
  }
  function clue(){
    group(320,267,-.075+.055*b,1,1,()=>{
      sheet(369,318);print(-129,-103,260,4,18,stone);
      print(-129,31,260,5,18,stone);
      print(-129,-12,76,1);print(57,-12,68,1);
      line(-43,3,43,3,cinnabar,1.4);
      group(158*a,-12-65*a+191*b,.32*a-.45*b,1,1,()=>{
        sheet(92,48,false);
        repeat(5,k=>group(-29+k*14,0,PI*b*.52,1,1,()=>{line(0,-8,0,8,k%2?cinnabar:ink,3);line(-4,-4,4,-4,stone,1)}));
      });
      stamp(-129,126,23,c);
    });
  }
  function sealed(){
    group(320,265,-.04+.05*c,1,1,()=>{
      group(86+25*c,0,.11*(1-c),1,b,()=>{
        sheet(210,307);print(-73,-109,147,14,16,stone);
        type('II',0,122,23,cinnabar);
      });
      group(-114*b,0,-.07*(1-c),1,1,()=>{
        sheet(210,307);print(-73,-109,147,14,16,ink);
        type('I',0,122,23,cinnabar);
        group(0,0,0,1,a*(1-c),()=>{
          box(-103,-151,206,303,silk,ochre);
          path('M -103 -151 L0 0 L103 -151 M-103 152 L0 -1 L103 152',null,ochre);
          stamp(0,0,32);
        });
      });
      group(0,0,0,1,d,()=>{
        oval(0,0,42,42,paper,ochre,1.5);type('?',0,2,49,cinnabar);
      });
    });
  }
  const draw={vow:pivot,wool,proof,gift,rosarium,wonder,poker,creator,score:evaluation,pebble,'love-note':loveNote,clue,sealed}[id];
  // Slow continuous drift keeps the same point of attention through the holds.
  group(320,270,(x-.5)*.044,1+.055*sin(PI*x),1,()=>{ctx.translate(-320,-270);draw()});
  ctx.restore();
}
