// The register turns one passage from eight beats into five.
for (const b of all('[data-slots]')) b.addEventListener('click',()=>{
  const overlap=b.dataset.slots==='2';
  all('[data-slots]').forEach(a=>a.setAttribute('aria-pressed',String(a===b)));
  all('.rail').forEach((row,j)=>{
    [...row.querySelectorAll('.tile')].forEach((item,i)=>item.style.setProperty('--offset',i*(overlap?1:2)+j));
  });
  $('.score').classList.toggle('paired',overlap);
  $('#beat-count').textContent=localText(overlap?'五拍':'八拍',overlap?'Five beats':'Eight beats');
  $('#beat-note').textContent=localText(overlap?'写出甲时读入乙，省下三拍。':'写出甲，再读乙。四块数据轮流走。',overlap?'Read B while writing A. Save three beats.':'Write A, then read B. The blocks take turns.');
});

const trace = $('#trace');
const blooms=all('.botanical [data-index]');
function showTrace(){
  const n=Number(trace.value);
  $('#how-many').value=n;
  for (const el of blooms) {
    const i=Number(el.dataset.index);
    el.classList.toggle('unread',i>=n);
    el.classList.toggle('latest',i===n-1 && n<15);
  }
}
trace.addEventListener('input',showTrace);
$('#punctuation').addEventListener('toggle',()=>{
  if ($('#punctuation').open) {
    trace.value='15';
    showTrace();
  }
});
showTrace();

for (const option of all('[data-seed]')) option.addEventListener('click',()=>{
  for (const item of all('[data-seed]')) item.setAttribute('aria-pressed',String(option===item));
  for (const line of all('[data-take]')) line.hidden=line.dataset.take!==option.dataset.seed;
});
$('[data-seed="2"]').click();

// Ordinary prose moves at normal scroll speed. Animate the object being read
// only as the reader passes it, preserving an equivalent static page.
const details = [
  ['.spread', (el,u)=>el.style.setProperty('--angle-book',(-18*(1-u))+'deg')],
  ['.couplet', (el,u)=>el.style.setProperty('--reveal',u)],
  ['.botanical figure',(el,u)=>{
    for (const flower of el.querySelectorAll('.bloom')) {
      const reveal = unit(1.55*u - (14-Number(flower.dataset.index))*.039);
      flower.style.setProperty('--opened',String(.28+.72*reveal));
    }
  }]
];
for (const [selector,draw] of details) {
  const el=$(selector);
  follow(el,el,({top,height})=>draw(el,screen.matches ? glide((innerHeight-top)/(innerHeight*.72+height*.12)) : 1));
}

// Let each chapter's field painting enter the gutter with the first paragraph.
// It never adds a stop, and jumps and reverse scroll use the same coordinates.
for(const id of ['textbook','letter-address','two-voices','two-letters','schoolhouse','missing-thread','translations','return-work','cafe-painting']){
  const panel=document.querySelector('#'+id+' > .copy, #'+id+' .song-stage');
  if(!panel)continue;
  panel.classList.add('leaf-opening');
  const margin=document.createElement('span');
  margin.className='leaf-margin';
  margin.setAttribute('aria-hidden','true');
  panel.append(margin);
  const route=id==='two-voices'?panel.parentNode:panel;
  follow(route,panel,({top,height,travel})=>{
    const u=screen.matches?glide((innerHeight-top)/(innerHeight+height+travel)):.5;
    margin.style.setProperty('--held',String(u));
  });
}
