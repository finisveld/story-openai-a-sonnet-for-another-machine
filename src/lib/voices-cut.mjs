// A plate and a handful of silent readings. The proof is the one shared
// shot. Every other root is present only in the long edition.
{
  const ease=(x,a,b)=>{
    const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
    return t*t*(3-2*t);
  };
  // x/y in pixels of Bohr’s 1240 × 1020 study. Pan down the centre seam
  // and end on the full sheet, available to the reader's usual loupe.
  const cameras=[
    [0,620,510,1],[.12,310,170,2.02],[.18,310,170,2.02],[.29,930,170,2.02],
    [.34,930,170,2.02],[.43,930,510,2.02],[.53,930,510,2.02],[.61,310,510,2.02],
    [.70,310,850,2.02],[.73,310,850,2.02],[.81,930,850,2.02],[.86,930,850,2.02],[.99,620,510,1]
  ];
  function camera(u){
    const i=cameras.findIndex(([at])=>at>u);
    if(i<=0)return [620,510,1];
    const a=cameras[i-1],b=cameras[i];
    const t=ease(u,a[0],b[0]);
    return a.slice(1).map((start,k)=>start+(b[k+1]-start)*t);
  }
  for(const root of all('.voice-study')){
    const stage=root.querySelector('.voice-silk');
    const notes=[...stage.querySelectorAll('.voice-comment p')];
    const pieces=[...stage.querySelectorAll('[data-vc-item]')];
    const picture=stage.querySelector('.original img');
    const kind=root.dataset.motion;
    let last,detach;
    function show(progress){
      if(progress===last)return;
      last=progress;
      const u=progress??1;
      const index=Math.min(notes.length-1,Math.floor(u*notes.length));
      for(const [i,note] of notes.entries())note.hidden=!(kind==='returnpath'&&progress===null)&&i!==index;
      const set=(name,value)=>stage.style.setProperty('--vc-'+name,String(value));
      set('time',u);
      if(picture){
        const [x,y,scale]=camera(u);
        // The plate is 1240×1020; a single cell occupies half its width
        // and one third of its height. Reframe x/y independently of zoom.
        const dx=(620-x)/1240*100,dy=(510-y)/1020*100;
        const clamp=n=>Math.min((scale-1)*50,Math.max((1-scale)*50,n*scale));
        picture.style.transform='translate('+clamp(dx)+'%,'+(dy*scale)+'%) scale('+scale+')';
        // At full zoom, mask out the row above and below the current study.
        // At the endpoints leave the whole original and its link intact.
        picture.parentElement.style.clipPath=scale===1?'':'inset('+Math.max((scale-1)*17,Math.abs(dy*scale)-(scale-1)*50)+'% 0)';
      }
      if(kind==='letterwords'){
        pieces.forEach((word,i)=>{
          word.style.setProperty('--mark',progress===null?1:.32+.68*ease(u,i*.23,i*.23+.15));
        });
      }
      if(kind==='copytable'){
        pieces.forEach((word,i)=>{
          const p=ease(u,i*.16+.025,i*.16+.44);
          word.style.opacity=String(ease(p,0,.13));
          word.style.setProperty('--travel',p);
          word.style.setProperty('--lift',Math.sin(Math.PI*p));
        });
      }
      if(kind==='samework'){
        const shifts=[0,ease(u,.21,.49),ease(u,.34,.62),ease(u,.48,.76)];
        pieces.forEach((item,i)=>{
          const distance=shifts.slice(0,Math.floor(i/2)+1).reduce((sum,step)=>sum+step,0);
          item.style.transform='translateX('+(-distance*100)+'%)';
        });
        set('overlap',shifts[3]);
      }
      if(kind==='echodoor'){
        set('sent',ease(u,.04,.35));
        set('return',ease(u,.57,.93));
        set('listener',ease(u,.28,.64));
      }
      if(kind==='soundname'){
        set('understand',ease(u,.08,.33));
        set('sound',ease(u,.36,.61));
        set('join',ease(u,.65,.95));
      }
      if(kind==='returnpath'){
        pieces.forEach((stamp,i)=>{
          const across=ease(u,i*.25-.055,i*.25+.11);
          stamp.style.opacity=String(.24+.76*across);
          stamp.style.setProperty('--across',across);
        });
      }
      if(kind==='threevoices'){
        pieces.forEach((stem,i)=>stem.style.opacity=String(.18+.82*ease(u,.05+i*.3,.21+i*.3)));
      }
    }
    const update=()=>{
      detach?.();detach=undefined;
      if(screen.matches){
        detach=follow(root,stage,({progress,travel})=>show(progress>=1-.5/Math.max(1,travel)?1:progress));
      }else show(null);
    };
    screen.addEventListener('change',update);
    update();
  }
}
