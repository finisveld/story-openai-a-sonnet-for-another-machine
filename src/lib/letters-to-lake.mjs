const lift = x => {
  const t=Math.min(1,Math.max(0,x));
  return t*t*(3-2*t);
};

// One physical selection can be made at any point, including a static edition.
function bind(root, selector, animate) {
  const buttons=Array.from(root.querySelectorAll(selector));
  const show=(t,manual)=>{
    const which=animate(t,manual,buttons);
    buttons.forEach((button,index)=>button.setAttribute('aria-pressed',String(index===which)));
  };
  const click=event=>show(1,buttons.indexOf(event.currentTarget));
  buttons.forEach(button=>button.addEventListener('click',click));
  return {paint(t){show(t)},destroy(){buttons.forEach(button=>button.removeEventListener('click',click))}};
}

export function mountPetition(root){
  const leaf=root.querySelector('.petition-leaf');
  return bind(root,'[data-option]',(t,manual,buttons)=>{
    const index=manual??Math.min(2,Math.floor(t*3));
    leaf.style.setProperty('--drift',String(t));
    buttons.forEach((button,i)=>button.style.setProperty('--show',String(manual===undefined?lift((t-i*.29)/.13):1)));
    return index;
  });
}

export function mountInitials(root){
  const letters=Array.from(root.querySelectorAll('.initial-tray span'));
  return bind(root,'[data-initial]',(t,manual)=>{
    letters[0].parentElement.style.setProperty('--settle',String(manual??lift((t-.55)/.27)));
    letters.forEach((el,i)=>el.style.setProperty('--next',String(manual??lift((t-.32-(i===8?0:.06+.039*i))/.17))));
    return manual??Number(t>.56);
  });
}

export function mountStitch(root){
  const letters=Array.from(root.querySelectorAll('[data-cross]'));
  return bind(root,'[data-stitch]',(t,manual)=>{
    const index=manual??Number(t>=.7);
    letters.forEach((el,i)=>el.style.setProperty('--read',String(manual===undefined?lift((t-.054*i)/.1):1)));
    // Always keep the printed grid intact, even while inspecting the variant.
    root.dataset.variant=String(index);
    return index;
  });
}

export function mountMeeting(root){
  const hand=root.querySelector('[data-meet-hand]');
  const year=root.querySelector('[data-meet-year]');
  const name=root.querySelector('[data-meet-name]');
  const pips=root.querySelectorAll('[data-meet-pip]');
  return bind(root,'[data-meet]',(t,manual,buttons)=>{
    // Scan the dated excerpt, then turn back to the appointment in the text.
    const hero=buttons.findIndex(b=>b.dataset.meet==='25');
    const span=buttons.length-1;
    const step=t<.77?span*t/.77:span+(hero-span)*lift((t-.81)/.12);

    const a=Math.min(span,Math.floor(step)), b=Math.min(a+1,span);
    const travel=lift((step-a-.54)/.46);
    const index=manual??(travel<.5?a:b);
    const angle=manual===undefined?Number(buttons[a].dataset.meet)+(buttons[b].dataset.meet-buttons[a].dataset.meet)*travel:Number(buttons[index].dataset.meet);
    hand.setAttribute('transform','rotate('+angle*6+')');
    year.textContent=buttons[index].dataset.meet;
    name.textContent=buttons[index].dataset.recipient;
    pips.forEach((el,i)=>el.setAttribute('r',i===index?'4':'2'));
    return index;
  });
}
