// Move between details in a single print, or carry one brush into the next chapter.
{
  const tau=Math.PI*2;
  const paper=(u,k)=>[195+510*u,132+38*k-23*Math.sin(Math.PI*u)];
  const bank=(u,k)=>[140+620*u,182+18*k+14*Math.sin(u*9+k*.5)];
  const flight=(u,k)=>[200+500*u,210+92*Math.sin(tau*u+(k<2?Math.PI:0))+(k-2)*6];
  const bloom=(u,k)=>{
    const a=k*tau/5+Math.sin(tau*u)*.58-1.57, r=142*Math.sin(Math.PI*u);
    return [450+r*Math.cos(a),205+r*Math.sin(a)];
  };
  const leaves=(u,k)=>[450+(185-13*k)*Math.sin(tau*u),230+(58-k*6)*Math.cos(tau*u)+k*13];
  const dial=(u,k)=>[450+(130-k*6)*Math.sin(tau*u),213-(130-k*6)*Math.cos(tau*u)];
  const scenes={2:[flight,bloom],3:[bloom,paper],4:[paper,bank],5:[bank,leaves],6:[leaves,dial]};
  // Normalized art coordinates and magnification. Preserve both focal points
  // on a phone without forcing it to show the entire landscape at once.
  const views={
    letter:[[.351,.43,1.45],[.666,.393,1.19]],
    strings:[[.315,.31,1.13],[.738,.265,1.36]],
    dew:[[.337,.246,1.18],[.731,.424,1.51]]
  };
  function reframe(img,view,t,width,height){
    const [a,b]=view,u=glide(t);
    const w=Math.max(width,height*1672/941), h=w*941/1672;
    const z=blend(a[2],b[2],u);
    // Compose both endpoint crops before travelling. Clamping a moving
    // focus each frame would let zoom drag the centre backwards at the edge.
    function shift(size,extent,axis,anchor){
      function center(view){
        const span=size/(extent*view[2]);
        return Math.max(span/2,Math.min(1-span/2,view[axis]+(.5-anchor)*span));
      }
      return size/2-extent*z*blend(center(a),center(b),u);
    }
    const x=shift(width,w,0,.5);
    const y=shift(height,h,1,.35);
    img.style.width=w+'px';
    img.style.height=h+'px';
    img.style.transform='translate3d('+x+'px,'+y+'px,0) scale('+z+')';
  }
  for(const root of all('[data-passage]')){
    const i=Number(root.dataset.passage),art=root.firstElementChild;
    const view=views[root.dataset.pan], [from,to]=scenes[i]||[], engine=createPassageDriver(2550+i*85);
    const strokes=[...art.querySelectorAll('path')].map((path,k)=>({path,points:Array.from({length:121},(_,n)=>[...from(n/120,k),...to(n/120,k)])}));
    const point=art.querySelector('circle'), caption=art.querySelector('figcaption'),picture=art.querySelector('img');
    let last,raf,jump=true,progress=0,width,height,travel;
    function paint(t){
      if(t===last)return;
      last=t;
      const curve=glide((t-.09)/.8);
      if(view)reframe(picture,view,t,width,height);
      else picture.style.transform='scale('+(1.12+.09*t)+') translateX('+((i%2?-1:1)*(t-.5)*8)+'%)';
      caption.style.opacity=String(.12+.88*glide((t-.22)/.5));
      caption.style.transform='translateY('+(1-t)*20+'px)';
      strokes.forEach(({path,points},k)=>{
        const alpha=glide((curve-.025*Math.abs(k-2))/.95);
        const coords=points.map(([x,y,X,Y],n)=>{
          const u=n/120, q=glide((alpha-u*.19)/.81);
          const px=blend(x,X,q),py=blend(y,Y,q)+12*Math.sin(q*Math.PI)*Math.sin(u*tau*2);
          if(k===2&&n===Math.round(curve*120)){
            point.setAttribute('cx',px);point.setAttribute('cy',py);
          }
          return px.toFixed(1)+' '+py.toFixed(1);
        });
        path.setAttribute('d','M'+coords.join('L'));
        path.style.opacity=String((k===2?.91:.48-.075*Math.abs(k-2))*(.72+.28*Math.sin(t*Math.PI)));
      });
    }
    function tick(now,reflow=false){
      const director=document.documentElement.classList.contains('directing');
      const state=engine(progress,now,{director,reduced:!screen.matches||!travel,jump,reflow});
      jump=false;
      paint(state.progress);
      if(state.running)raf=requestAnimationFrame(time=>tick(time));
    }
    window.addEventListener('hashchange',()=>{jump=true;refresh()});
    follow(root,art,frame=>{
      cancelAnimationFrame(raf);
      const reflow=width!==frame.width||height!==frame.height||travel!==frame.travel;
      if(reflow)last=undefined;
      ({progress,width,height,travel}=frame);
      if(frame.top<innerHeight*1.4&&frame.top>-travel-innerHeight)picture.loading='eager';
      tick(performance.now(),reflow);
    });
  }
}
