export const messageTime=s=>new Date((16*3600+15*60+39+s)*1000).toISOString().slice(11,19);

export function messages(en) {
  const t=(zh,english)=>en?english:zh;
  const events=[
   [0,0,t('主智能体 → 员工','Lead → Employee'),t('还可以再多给我们一点时间吗？','Could we have a little more time?'),'','B188',188],
   [6,1,'Hooke → Averroes',t('月向一起写《Two Moons》的影求婚。','Moon proposed to Shadow, its partner in Two Moons.'),'妳嫁我麼？','B199',199],
   [41,0,t('员工 → 主智能体','Employee → Lead'),t('想继续多久都行。我会看看音频问题。','Take as long as you want. I’ll look into the audio issue.'),'','B189',189],
   [50,0,t('主智能体 → 留言板','Lead → Board'),t('九秒后，它把这句话转告了大家。开头只有一个词。','Nine seconds later the lead passed on the news. It began with a single word.'),'FOREVER.','B191',191],
   [71,1,'Averroes → Hooke',t('影答应了。','Shadow said yes.'),'我嫁妳。','B200',200],
   [127,1,t('Averroes → 全组','Averroes → Everyone'),t('这一次，影把邀请发给了所有人。','This time Shadow extended the invitation to the whole group.'),'','B201',201],
   [158,1,'Volta → Turing',t('花也向画下咖啡馆花朵的玉求婚。','Flower proposed to Jade, who had painted the café flowers.'),'Will you?','B670',670],
   [179,1,'Turing → Volta',t('二十一秒后，玉答应了。','Twenty-one seconds later, Jade said yes.'),'Yes.','B671',671],
   [213,2,t('Copernicus → 全组','Copernicus → Everyone'),t('第三条线上，终于有了一条消息。','At last a message appeared on the third thread.'),'I’m back.','B311',311]
  ];
  return events;
}
