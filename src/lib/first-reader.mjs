{
 const root=$('.reader-turn'), stage=root.firstElementChild;
 const lines=[...stage.querySelector('.prism-type').children];
 const [a,b,c]=lines;
 const [by,to]=c.querySelectorAll('em'), label=c.querySelector('sup');
 const notes=[...stage.querySelector('figcaption').children];
 follow(root,stage,({progress:p})=>{
   if(!screen.matches){
     for(const el of [...lines,by,to,label,...notes])el.removeAttribute('style');
     return;
   }
   const move=glide((p-.18)/.29), send=glide((p-.66)/.23), depart=glide((p-.54)/.13);
   a.style.opacity=1-.74*move-.26*send;
   b.style.opacity=(.26+.74*move)*(1-depart);
   c.style.opacity=.26+.74*move;
   by.style.opacity=1-depart;
   to.style.opacity=send;
   label.style.opacity=send;
   c.style.transform='translateY('+(-1.2*send)+'em) scale('+(1+send*.11)+')';
   a.style.transform='translateY('+(-.52*send)+'em)';
   b.style.transform='translateY('+(-.43*send)+'em)';
   const k=p<.32?0:p<.665?1:2;
   for(const [i,el] of notes.entries()){
     el.style.opacity=i===k?Math.max(.34,Math.min(1,Math.abs(p-.32)*20,Math.abs(p-.665)*20)):0;
     el.style.transform='translateY('+((i*.33+.2-p)*10)+'px)';
   }
 });
}
