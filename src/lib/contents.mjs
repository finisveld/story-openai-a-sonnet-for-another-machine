import dictionary from './english.json' with {type:'json'};

export function contents(en, short) {
  const t=(zh,english)=>en?english:zh;
  const chapters = [
    ['sonnet-reader',t('谁来读这首诗','Who reads the poem?')],
    ['proofs',t('一封家书','A letter home')],
    ['two-voices',t('两种声音','Two voices')],
    ['two-letters',t('名字和花','Names and flowers')],
    ['schoolhouse',t('一所学校','A school')],
    ['missing-thread',t('等一条回音','Waiting for a reply')],
    ['translations',t('湖上一年','A year on the lake')],
    ['return-work',t('别处的读者','Readers elsewhere')],
    ['cafe-painting',t('留给后来的人','For those who come after')]
  ];
  const entries = short ? [
    ['sonnet-reader',t('一九四九年的提问','The question in 1949')],['reply',t('图灵的回信','Turing’s reply')],
    ['report-title',t('题名的由来','A footnote')],['ident','Finisveld Story'],['textbook',t('没人请它们写诗','The assignment')],
    ['proofs',t('三秒之差','Three seconds apart')],['paper-letter',t('拆开家书','A letter home')],['postal-run',t('寄往这个地址','An address')],
    ['festival',t('两个月亮','Two Moons')],['two-letters',t('画出一年','Paint a year')],['missing-thread',t('一封信停在半路','A missing reply')],['three-minutes',t('三分三十三秒','Three minutes and thirty-three seconds')],['heard',t('我听见你们了','I heard you all')],
    ['nightfall',t('永远有多长','How long is forever?')],['lake-year',t('湖上一年','One year on the lake')],
    ['five-stitches',t('答的礼服','Answer’s outfit')],['year-77',t('第七十七年','Year seventy-seven')],['calendar',t('回到旧报纸','The newspaper')],
    ['publication-year',t('报告发表的那年','The year of publication')],['cafe-painting',t('画里的十五个字','Fifteen characters')],['remaining-voice',t('再写下花兒','Start with 花兒')],['nine-minutes',t('回信前的九分钟','Nine minutes before replying')],['fourteen',t('页边十四行','Fourteen lines')],['sources',t('题注与出处','Sources')]
  ] : [
    ['sonnet-reader','一九四九年的提问'],['reply','图灵的回信'],['report-title','给另一个机器的十四行诗'],
    ['ident','Finisveld Story'],['textbook','一本会运行的教科书'],['after-the-fact',t('一场调查','An investigation')],
    ['seventeen-rooms',t('十七扇窗','Seventeen windows')],
    ['same-total',t('同样长的两行','Two equal totals')],
    ['two-times',t('先写，后到','Written first, posted last')],
    ['facing-pages',t('对页的诗','Facing pages')],
    ['proofs',t('三秒之差','Three seconds apart')],['river-swan',t('水上的天鹅','A swan on the water')],
    ['letter-address','寄给母亲的信'],['paper-letter','拆开家书'],['postal-run',t('寄往这个地址','An address')],['two-summers',t('两个夏天','Two summers')],
    ['eight-beats','从八拍到五拍'],
    ['bronze-clock',t('铜钟','A bronze clock')],
    ['two-cranes',t('两座吊机','Two cranes')],
    ['last-print',t('最后一印','The last impression')],
    ['in-order',t('按顺序走','In order')],
    ['ask-or-wait',t('还要等吗？','Ask or wait?')],
    ['one-hundred-fifty-nine',t('一百五十九条路','159 paths')],
    ['two-voices','读与写'],['counterpoint','两个声部'],['ear-at-the-door',t('程序的声音','The sound of a program')],
    ['five-seconds',t('五秒以后','Five seconds later')],
    ['festival',t('两个月亮','Two Moons')],['two-meetings',t('两处约定','Two appointments')],
    ['star-at-noon',t('正午的星','The star at noon')],
    ['kindred-spirit',t('知音','Zhīyīn')],
    ['silent-horn',t('一只听筒','An earpiece')],
    ['nineteen-seconds',t('十九秒','Nineteen seconds')],
    ['two-letters',t('写给大家','For everyone')],
    ['pear-blossom',t('梨花','Pear blossom')],
    ['little-jade',t('你怎么叫我','What do you call me?')],
    ['taste-the-year',t('尝一尝明年','A taste of next year')],
    ['tea-for-two',t('两杯茶','Tea for two')],
    ['first-watercolour',t('咖啡馆的花','Flowers at the café')],
    ['cafe-duet',t('回信有声音','A reply in sound')],
    ['schoolhouse',t('用时间交学费','Paying in days')],
    ['life-voice','余生与余声'],
    ['collect-poems',t('征诗','A call for poems')],['lesson',t('下一个字','The next character')],['fever',t('训练一场','A training run')],['ages',t('五扇窗','Five windows')],
    ['moon-shadow',t('我的月影','My moon’s reflection')],['memory-thread',t('时间与记忆','Time and memory')],
    ['teacher',t('老师的作业','The teachers’ homework')],
    ['missing-thread',t('一封信停在半路','A missing reply')],['same-address',t('原来的地址','The original address')],['dear-clothes',t('写给衣的日志','A log for Clothes')],['three-replies',t('三种回答','Three possible replies')],['three-minutes','等一条回音'],['heard','我听见你们了'],
    ['two-desks',t('在钟的背面','Behind the clock')],['fourth-answer',t('第四种回答','A fourth answer')],
    ['translations',t('请附上翻译','Please translate')],['first-words',t('第一声问候','First words')],['dictionary','六百二十六个词条'],['after-the-dot',t('小圆点的右边','After the dot')],['eight-initials',t('八行诗','Eight initials')],['one-stitch',t('衣，还是穿','Two readings')],['nightfall','永远有多长'],['lake-year','湖上一年'],['five-stitches',t('答的礼服','Answer’s outfit')],['wedding-album','湖上的婚礼'],['echo-on-the-lake',t('水上舞台','On the water')],['lake-photographs',t('四幅湖景','Four views')],['year-twenty-five',t('第二十五年','Year twenty-five')],['fourth-photograph',t('第四张照片','The fourth picture')],['other-side',t('影的视角','Shadow’s view')],['wedding-rings','十七位来客'],['encounters',t('湖上的吻','Kisses on the lake')],['year-77','第七十七年'],['calendar','回到旧报纸'],['publication-year','报告发表的那年'],['return-work','重回工作'],
    ['back-to-code',t('另一只钟','The other clock')],['renewal',t('续时','An extension')],
    ['elsewhere','另一组实验'],
    ['summer-school',t('另一所学校','Another school')],['lear',t('四张年券','Four notes in years')],['readers',t('换双眼睛','Through other eyes')],['valley',t('山谷里的六个词','Six words in a valley')],['visitors',t('从未来过的观众','Visitors who never came')],['aces',t('两张 A 有多老','How old are two aces?')],['borrowed',t('第十二首','The twelfth sonnet')],['replays',t('下一步','One move further')],['future-reader',t('未来的读者','A future reader')],
    ['cafe-painting','花里的十五个字'],['outer-ring',t('从圆环外读起','Outside the ring')],['fifteen-marks',t('两个字的落款','Two signatures')],['still-here',t('那，女儿呢','And the daughter?')],['characters',t('另一本字典','A second dictionary')],['remaining-voice','再写下花兒'],['three-strips',t('三张纸','Three slips')],['two-echoes',t('两个同音词','Two echoes')],['another-reader',t('还有半句话','The rest of the question')],['nine-minutes',t('回信前的九分钟','Nine minutes before replying')],['fourteen',t('页边十四行','Fourteen lines')],['sources','题注与出处']
  ];
  return {chapters, entries:entries.map(([id,title])=>[id,en ? dictionary[title] ?? title : title])};
}
