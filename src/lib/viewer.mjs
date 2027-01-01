const covers=$('.cover-group img');
const fragments=Array.from({length:4},(_,i)=>{
  const piece=document.createElement('span');
  piece.className='cover-part';
  piece.style.left=i*25+'%';
  // Cloning a lazy image starts a fetch before it has a layout box.
  const portion=document.createElement('img');
  portion.alt='';
  portion.width=covers.getAttribute('width');
  portion.height=covers.getAttribute('height');
  portion.decoding='async';
  portion.setAttribute('aria-hidden','true');
  portion.style.left=-i*100+'%';
  piece.append(portion);
  covers.parentNode.append(piece);
  return piece;
});
const foldCovers=createStairReveal(4);
new ResizeObserver(([entry])=>{
  const width=entry.contentRect.width;
  coverSlices(width,fragments.length,devicePixelRatio).forEach(({left,width:part},i)=>{
    const slice=fragments[i];
    Object.assign(slice.style,{left:left+'px',width:part+'px'});
    Object.assign(slice.firstElementChild.style,{left:-left+'px',width:width+'px'});
  });
}).observe(covers);
illustration('.cover-group',t=>{
  covers.style.opacity=t>=.85?'1':'0';
  foldCovers(t).forEach(({x,y,turn,opacity},i)=>{
    Object.assign(fragments[i].style,{opacity:t>=.85?'0':String(opacity),transform:'translate('+x+'%,'+y+'%) rotate('+turn+'deg)'});
  });
});
const readGrid=createGridReading(8);
const study=$('.bilingual-study');
const highlights=readGrid.cells().map(({which,row,column})=>{
  const cell=document.createElement('i');
  cell.style.left=(which==='initials'?44.7:5+4.64*column)+'%';
  cell.style.top=(26.25+row*6.93)+'%';
  study.querySelector('a').append(cell);
  return cell;
});
let gridFocus=null,gridAt=1;
const readings=document.createElement('div');
readings.className='grid-readings';
for(const [mode,caption] of [['down','↘'],['up','↙'],['initials','Aa'],[null,'✣']]){
  const key=document.createElement('button');
  key.type='button';
  key.textContent=caption;
  key.setAttribute('aria-label',({down:localText('向下读','Read down'),up:localText('从右上往左下读','From top right to bottom left'),initials:localText('首字母','Initials')})[mode]??localText('合看','All readings'));
  key.setAttribute('aria-pressed',String(mode===null));
  key.addEventListener('click',()=>{
    stopDirector();
    gridFocus=gridFocus===mode?null:mode;
    for(const btn of readings.children)btn.setAttribute('aria-pressed',String(gridFocus?btn===key:btn===readings.lastElementChild));
    traceGrid(gridAt);
  });
  readings.append(key);
}
study.append(readings);
study.addEventListener('click',event=>{
  if(!event.target.closest('a')||!event.detail||event.shiftKey||event.altKey||event.metaKey||event.ctrlKey)return;
  const rect=study.querySelector('img').getBoundingClientRect();
  const hit=readGrid.hit((event.clientX-rect.x)/rect.width,(event.clientY-rect.y)/rect.height,
    rect.width,rect.height,Math.max(9,rect.width*.023));
  if(!hit)return;
  event.preventDefault();
  event.stopPropagation();
  readings.children[['down','up','initials'].indexOf(hit.which)].click();
},true);
function traceGrid(t){
  const manual=gridFocus&&!readerRoot.classList.contains('recording')&&(!activeDirector||visibleDetail()==='grid');
  const {down,up,initials}=manual?readGrid.focus(gridFocus,1):readGrid(t);
  [...down,...up,...initials].forEach((amount,i)=>highlights[i].style.opacity=String(amount));
}
illustration('.bilingual-study',t=>{
  gridAt=t;
  if(!readerRoot.classList.contains('directing'))traceGrid(t);
});
