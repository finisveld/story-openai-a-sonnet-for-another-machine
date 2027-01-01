// The fourteen links reconstruct the page. Its lower fold uses the same
// crease and back of the paper as the opening newspaper, in local coordinates.
{
  const root=$('#fourteen'),stage=root.querySelector('.last-leaf');
  const lines=all('#fourteen li');
  const strip=root.querySelector('.last-fold');
  const [note,front,back,shadow]=strip.children;
  const plan=[
    [0,1300,7700,'fourteen'],[.32,850,6600,'margin-column'],
    [.61,1050,2750,'margin-rest'],[.78,3050,2450,'margin-question'],
    [1,4150,2250,'margin-footnote']
  ];
  let measure,print;
  addTake(root,stage,plan,(x,w,h)=>{
    if(measure!==w){
      measure=w;
      print=createReturn(lines.length,{width:w});
    }
    const frame=print(.226+Math.min(.774,x*.96));
    for(const [i,{x:dx,y,opacity,turn}] of frame.lines.entries()){
      const el=lines[i];
      el.style.opacity=opacity;
      el.style.transform='translate('+dx*.48+'px,'+y*.5+'px) rotate('+turn*.45+'deg)';
      el.inert=opacity<.3;
    }
    const turn=unit((x-.785)/.211);
    const fold=liftedLeaf(strip.clientWidth,strip.clientHeight,turn);
    const {nx,ny,offset}=fold;
    strip.style.setProperty('--fold-angle',90+Math.atan2(ny,nx)*180/Math.PI+'deg');
    strip.style.setProperty('--fold-seam',offset+'px');
    front.style.clipPath=polygon(fold.face);
    back.style.clipPath=polygon(fold.reverse);
    shadow.style.opacity=turn<1?1:0;
    note.inert=turn<.96;
  });
  screen.addEventListener('change',()=>{
    if(screen.matches)return;
    for(const el of [...lines,note]){
      el.inert=false;
      el.removeAttribute('style');
    }
  });
}

// Bring the two original woodcuts back together. The press stays in the
// margin of the actual notes so ordinary links, hashes and selection work.
{
  const sources=$('#sources'),sheet=sources.querySelector('.copy');
  const card=isShort&&recording?sources.querySelector('.end-print'):null;
  const plate=document.createElement('div');
  plate.className='closing-plate';
  plate.setAttribute('aria-hidden','true');
  for(const selector of ['.lead img','.letter-core img']){
    const print=$('#sonnet-reader '+selector).cloneNode();
    print.alt='';
    plate.append(print);
  }
  (card||sources).prepend(plate);
  const stage=card||plate;
  const plan=card?[[0,1300,3350,'sources'],[.34,950,4200,'impression'],
    [.8,900,2250,'colophon'],[1,3250,0,'finish']]:[];
  if(card){
    sources.classList.add('last-impression');
  }else{
    // Let one viewport of type pass at a time. Derive the length from the
    // real column after wrapping, including the optional type licence.
    function setCredits(){
      if(!screen.matches)return;
      const height=stage.getBoundingClientRect().height;
      if(!(height>0))return;
      const travel=sources.getBoundingClientRect().height-height;
      const count=Math.max(1,Math.ceil(travel/height));
      const reading=dwellMs(sheet.innerText,readerRoot.lang);
      const duration=Math.max(reading,Math.round((1+travel/height)*(isShort?12500:18500)));
      plan.length=0;
      for(let i=0;i<count;i++){
        plan.push([i/count,i?1300:3100,Math.round(duration/count),i?'pull':'sources']);
      }
      plan.push([1,3650,0,'finish']);
    }
    setCredits();
    screen.addEventListener('change',setCredits);
    const sizes=new ResizeObserver(setCredits);
    sizes.observe(sources);
    sizes.observe(stage);
  }
  sources.setAttribute('data-local-join','');
  addTake(sources,stage,plan,x=>{
    plate.style.setProperty('--pen-drift',String(x));
    plate.style.setProperty('--valve-ink',String(glide((x-.09)/.67)));
    if(card){
      card.style.setProperty('--letterpress',String(glide((x-.05)/.74)));
      card.style.setProperty('--edition',String(glide((x-.7)/.26)));
    }
  });
}
