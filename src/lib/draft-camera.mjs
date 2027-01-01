// Follow a unit of data across the same diagram. Light the empty queue
// during its wait, then leave the arriving letter on the next page.
{
  const run=$('.diagram-trip');
  if(run){
    const stage=run.querySelector('.diagram');
    run.dataset.ownCamera='';
    run.dataset.reveal='register';
    const change=document.createElementNS('http://www.w3.org/2000/svg','g');
    change.setAttribute('aria-hidden','true');
    for(const [i,cx] of [98,340,582].entries()){
      const circle=document.createElementNS(change.namespaceURI,'ellipse');
      for(const [k,v]of Object.entries({cx,cy:74,rx:68,ry:48,fill:'none',stroke:'#a44929','stroke-width':1.2,pathLength:1}))circle.setAttribute(k,v);
      change.append(circle);
    }
    stage.querySelector('svg').append(change);
    addTake(run,stage,[[0,1120,2660],[.37,1450,2860],[.63,1040,2400],[1,1560]],x=>{
      const here=glide(x/.37),there=glide((x-.63)/.37);
      stage.style.setProperty('--parcel-focus',String(here+there-1));
      stage.style.setProperty('--wait',String(glide((x-.27)/.18)*(1-glide((x-.61)/.22))));
      const values=[1-here,glide((x-.33)/.23)*(1-there),there];
      for(const [i,mark] of [...change.children].entries()){
        mark.setAttribute('stroke-dasharray',values[i]+' 1');
        mark.style.opacity=values[i];
      }
    });
    run.classList.add('registered');
  }
  const board=$('.spread');
  if(board){
    const caption=board.previousElementSibling;
    showEvidence('volumes',[caption,board],[[0,2700,2680],[1,3200,3450],[2,1200,2360],[3,3180,2480],[4,2600]],
      ({progress,write})=>{
        write('develop',progress(.05,1));write('open',progress(1.1,2.24));
        write('answer',progress(2.05,2.91));write('wide',progress(3.06,4));
      });
  }
  fitEvidence();
  screen.addEventListener('change',fitEvidence);
}
