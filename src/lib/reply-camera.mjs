{
  const root=$('#nine-minutes');
  const stage=root.querySelector('.nm-stage');
  addTake(root,stage,replyPlan,x=>{
    const pose=lastReplyFrame(x);
    for(const [key,value] of Object.entries(pose)){
      if(key==='sound')setReplyLevel(value);
      else stage.style.setProperty('--nm-'+key,value);
    }
  });
  screen.addEventListener('change',()=>{ if(!screen.matches)setReplyLevel(1) });
}
