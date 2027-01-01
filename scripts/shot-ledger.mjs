// Four local editions, exactly the same recorder grid as scripts/schedule.mjs.
// No external requests, network pages or private archive copies in the ledger.
import {strict as assert} from 'node:assert';
import {createHash} from 'node:crypto';
import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';
import {readingSchedule} from '../src/lib/film-sheet.mjs';

const root=fileURLToPath(new URL('..',import.meta.url));
const renders=process.env.SONNET_READERS?resolve(process.env.SONNET_READERS):join(root,'.renders');
const proofs=join(root,'.checks/shot-ledger');
const output=join(root,'docs','shot-ledger.zh-Hans.md');
const editions=['sonnet-reader','sonnet-reader-en','sonnet-short','sonnet-short-en'];
const files=[...editions.map(name=>name+'.html'),'schedule.md'];
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const digest=async file=>sha(await readFile(join(renders,file)));
const fingerprints=await Promise.all(files.map(digest));
const schedule=await readFile(join(renders,'schedule.md'),'utf8');
const fps=30;
const stamp=frames=>[Math.floor(frames/108000),Math.floor(frames/1800)%60,Math.floor(frames/30)%60,frames%30].map(n=>String(n).padStart(2,'0')).join(':');
const single=value=>value.replace(/[|]/g,'｜').replace(/[\r\n]+/g,' ').trim();
const shortTime=frames=>Math.floor(frames/1800)+':'+String(Math.floor(frames/30)%60).padStart(2,'0');
const tx=frame=>frame*1000/fps;
const sec=ms=>(ms/1000).toFixed(1);
const audit=process.argv.includes('--probe');
const base='http://127.0.0.1:4397/openai-a-sonnet-for-another-machine/';
await mkdir(proofs,{recursive:true});
const browser=await chromium.launch(process.env.BROWSER_PATH?{executablePath:process.env.BROWSER_PATH}:{channel:'chrome'});
const assetRoot=join(root,'public/openai-a-sonnet-for-another-machine/assets');
const assets=JSON.parse(await readFile(join(assetRoot,'index.json'),'utf8'));
const signatures=Object.fromEntries(await Promise.all(assets.map(async ({path})=>{
  const bytes=await readFile(join(assetRoot,path));
  return [bytes.toString('base64').slice(-140),path];
})));

assert.equal(Object.keys(signatures).length,assets.length,'Ambiguous picture signatures');
async function capture(name){
  const short=name.includes('short'),en=name.endsWith('-en');
  const page=await browser.newPage({offline:true,serviceWorkers:'block',viewport:{width:1280,height:720},deviceScaleFactor:.25});
  const errors=[];
  try{
    page.on('pageerror',e=>errors.push(e.message.slice(0,150)));
    const url=pathToFileURL(join(renders,name+'.html'));
    url.search='studio';
    await page.route('**/*',route=>route.request().url()===url.href?route.continue():route.abort());
    await page.goto(url.href,{timeout:90000});
    assert.deepEqual(errors,[],name+' startup errors');
    await page.waitForFunction(()=>typeof window.sonnetDirectorFrame==='function'&&typeof window.sonnetShot==='function',null,{timeout:9000});
    const data=await page.evaluate(async signatures=>{
      await document.fonts.ready;
      // Studio seeks can skip an entire lazy image's approach to the viewport.
      // Like chapter-studio.mjs, decode the local pictures before sampling.
      await Promise.all(Array.from(document.images,img=>{img.loading='eager';return img.decode()}));
      const duration=await window.sonnetDirectorFrame(0);
      const register=document.querySelector('#register');
      const titles=Object.fromEntries(Array.from(register.querySelectorAll('nav a'),a=>[a.hash.slice(1),a.querySelector('span').textContent.trim()]));
      const marks=window.sonnetChapters();
      const timing=window.sonnetTiming();
      const anchors=marks.map(({id})=>document.getElementById(id));
      const tops=marks.map(m=>window.sonnetShot(m.ms).y);
      const rows=marks.map((mark,i)=>{
        const start=mark.ms,end=marks[i+1]?.ms??duration;
        const holds=timing.holds.map(h=>({start:Math.max(h.start,start),end:Math.min(h.end,end)})).filter(h=>h.end>h.start);
        const longest=holds.sort((a,b)=>(b.end-b.start)-(a.end-a.start))[0]??{start,end:start};
        const sum=holds.reduce((a,h)=>a+h.end-h.start,0);
        return {id:mark.id,ms:start,endMs:end,longest,held:sum,y:tops[i],art:[],motions:[],snippets:[]};
      });
      const located=el=>{
        const y=el.getBoundingClientRect().top+scrollY;
        const i=tops.findLastIndex(top=>top<=y+.75);
        return rows[Math.max(0,i)];
      };
      for(const el of document.querySelectorAll('.class-trip,.night-shift,.return-water,.reading-take.has-focus,.evidence-set.in-lens,.diagram-trip.registered,.late-hours.projected,.nm-trip,.return-trip,.copy>p,.copy>blockquote,main img,main .journal li')){
        if(!el.getClientRects().length)continue;
        const row=located(el);
        if(el.matches('.class-trip'))row.motions.push(el.dataset.motion);
        else if(el.dataset.waiting)row.motions.push('waiting-'+el.dataset.waiting);
        else if(el.dataset.reveal)row.motions.push('study-'+el.dataset.reveal);
        else if(el.matches('.diagram-trip'))row.motions.push('register');
        else if(el.matches('.nm-trip'))row.motions.push('last-reply');
        else if(el.matches('.return-trip'))row.motions.push('last-fold');
        else if(el.matches('.reading-take'))row.motions.push('reading-'+el.dataset.figure);
        else if(el.matches('.night-shift'))row.motions.push('night-shift');
        else if(el.matches('.return-water'))row.motions.push('return-water');
        else if(el.matches('img')){
          const bytes=el.getAttribute('src')?.slice(-140);
          const match=signatures[bytes];
          if(match&&!row.art.includes(match))row.art.push(match);
        }else {
          const copy=el.innerText.trim().replace(/\s+/g,' ');
          if(copy)row.snippets.push(copy);
        }
      }
      const bridges=Array.from(document.querySelectorAll('.passage-track'),(el,i)=>({
        index:i,entry:el.nextElementSibling?.id,from:located(el).id,travel:Number(el.dataset.travel),
        glyph:el.querySelector('figcaption i')?.textContent,words:el.querySelector('figcaption span')?.textContent
      }));
      return {bridges,lang:document.documentElement.lang,edition:register.dataset.edition,hasAnchors:anchors.every(Boolean),
        chapters:JSON.parse(register.dataset.chapters||'[]'),marks,titles,duration,rows};
    },signatures);
    assert.equal(data.lang,en?'en':'zh-Hans',name+' language');
    assert.equal(data.edition==='short',short,name+' wrong cut');
    assert.ok(data.hasAnchors,name+' directory includes missing anchors');
    assert.deepEqual(data.marks.map(m=>m.id),Object.keys(data.titles),name+' directory order');
    assert.equal(data.rows.length,short?24:102,name+' section count');
    const chapterIds=short?['sonnet-reader']:data.chapters.map(([id])=>id);
    const sheet=readingSchedule(data.marks,data.titles,chapterIds,data.duration,fps);
    if(!short){
      assert.equal(sheet.groups.length,9);
      assert.deepEqual(data.bridges.map(b=>b.entry),chapterIds.slice(1),name+' missing chapter crossing');
      for(const b of data.bridges)assert.ok(b.words&&b.glyph&&b.travel>0,name+' empty crossing '+b.entry);
      const subset=schedule.split('## '+(en?'English':'中文')+' · ')[1]?.split('### Longest paragraphs')[0]??'';
      const listed=Array.from(subset.matchAll(/^\| .+ \| (\d+) \| (\d+) \| [\d.]+ \|$/gm),m=>[+m[1],+m[2]]);
      assert.deepEqual(listed,sheet.groups.flatMap(group=>group.sections.map(s=>[s.startFrame,s.endFrame])),
        name+' schedule drift. Rebuild all readers, then run node scripts/schedule.mjs.');
    }
    const sections=sheet.groups.flatMap(g=>g.sections);
    const directory=join(proofs,name);
    if(!audit)await mkdir(directory,{recursive:true});
    for(const [i,row] of data.rows.entries()){
      Object.assign(row,sections[i]);
      assert.ok(row.endFrame>row.startFrame,name+' empty section '+row.id);
      if(audit)continue;
      const {start,end}=row.longest;
      const frames=[row.startFrame+Math.floor((row.endFrame-row.startFrame)*.5)];
      if(end-start>=8000){
        frames.push(Math.ceil(start*fps/1000)+3,Math.floor(end*fps/1000)-3);
      }
      const hits=[];
      for(const frame of frames){
        await page.evaluate(async ms=>{await window.sonnetDirectorFrame(ms,true);await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))},tx(frame));
        const file=(i+1).toString().padStart(3,'0')+'-'+row.id+'-'+frame+'.png';
        const buffer=await page.screenshot({path:join(directory,file),timeout:25000});
        hits.push({frame,file,hash:sha(buffer)});
      }
      row.still=hits.length===3&&hits[1].hash===hits[2].hash;
      row.shots=hits;
    }
    assert.deepEqual(errors,[],name+' page errors');
    if(!audit){
      // Pair numbered contact sheets with the same clock and row order used below.
      const montage=await browser.newPage({offline:true});
      try{
        for(let i=0;i<data.rows.length;i+=20){
          const items=await Promise.all(data.rows.slice(i,i+20).map(async (row,j)=>({
            label:(i+j+1)+'  '+row.id+'  '+stamp(row.shots[0].frame),
            src:'data:image/png;base64,'+(await readFile(join(directory,row.shots[0].file))).toString('base64')
          })));
          const picture=await montage.evaluate(async items=>{
            const plate=document.createElement('canvas');
            plate.width=1280;plate.height=Math.ceil(items.length/4)*207;
            const g=plate.getContext('2d');
            g.fillStyle='#18332e';g.fillRect(0,0,plate.width,plate.height);
            g.fillStyle='#f8f1dc';g.font='13px monospace';
            await Promise.all(items.map(async ({label,src},j)=>{
              const img=new Image();img.src=src;await img.decode();
              const x=j%4*320,y=Math.floor(j/4)*207;
              g.drawImage(img,x,y,320,180);g.fillText(label,x+6,y+198,308);
            }));
            return plate.toDataURL('image/jpeg',.88).split(',')[1];
          },items);
          await writeFile(join(directory,'sheet-'+(i/20+1)+'.jpg'),Buffer.from(picture,'base64'));
        }
      }finally{await montage.close()}
    }
    console.log(name,data.rows.length,stamp(sheet.frames),audit?'timeline measured':'frames captured');
    if(!audit)await writeFile(join(proofs,name+'.json'),JSON.stringify({input:fingerprints[editions.indexOf(name)],...data},null,2)+'\n');
    return {...data,name,short,en,sheet};
  }finally{await page.close()}
}
let readers=[];
try {
  for(let i=0;i<editions.length;i+=2)readers.push(...await Promise.all(editions.slice(i,i+2).map(capture)));
}finally{await browser.close()}
assert.deepEqual(await Promise.all(files.map(digest)),fingerprints,'Reader changed during measurement. Repeat against a stable build.');
const [zh,en,shortZh,shortEn]=readers;
for(const [left,right] of [[zh,en],[shortZh,shortEn]]){
  assert.deepEqual(left.rows.map(row=>row.id),right.rows.map(row=>row.id),'edition mismatch');
}
assert.deepEqual(zh.chapters.map(c=>c[0]),en.chapters.map(c=>c[0]));
for(const {id} of shortZh.rows)assert.ok(zh.titles[id],id+' short section has no matching long section');
if(audit)process.exit(0);


// Authored against the scenes, not generated from tags. Keep these choices
// keyed to the anchors, so a missing/new page cannot silently inherit a note.
const notes=`
sonnet-reader|杰斐逊演讲与报纸铅字|把「能否写」留到末章的「知不知道」|只听纸声。检查翻页前能否读完质疑
reply|图灵的答话只在纸背出现一次|另一台机器退入纸背，露出七十七年|让年份占满一镜，回信是报刊采访的视觉编排
report-title|英文题名与脚注一|先安放 another machine，左边才印出 A sonnet for|题名读完，再接系列片头
ident|标题之后的系列片头|片名先落定，再进入第一份任务|核对标记起落，勿把系列片头插进报纸与回信之间
textbook|一项芯片任务，十六名助手，六套配色|看着时间过去三秒，天鹅落在另一份草稿里|并置两条记录，分清时间接近和读过彼此的话
after-the-fact|调查人员暂停会话的缘由|提早交代边界，结尾再拆因果|把联网通报与写诗记录分成两层，标出节选范围
seventeen-rooms|一间主屋与十六扇亮窗|用房间位置记住之后要来信的人|停在月和影的第一扇窗，少念名册
same-total|Volta 看两排忙闲格|从总量转向等待发生的地方|同总量的两行要齐头，手动点选后保留对照
two-times|起草和贴出的两只时钟|长信起笔在先，短信先到|长段切到同一张纸的另一时间戳，补明相差九十一秒
facing-pages|中英文对页里的灯芯和弯字|书脊接到下一张技术图|保留编者四行标记，不能让人误认机器原诗
proofs|Hume 原图与 Bohr 六套试色|颜色提问与诗稿只差三秒|图上保留样图原色，同时标明先后不能证明看过
river-swan|河上的天鹅游向家中餐桌|同一只鸟从散文进入家书|追一处银色反光，在餐桌边停下
letter-address|Hooke 的第一份可见诗稿|从书页标题移到家书称呼|把「第一份」限定为调查者找到的草稿，提前露出折缝
paper-letter|天鹅火漆与双语家书|称呼和寄件地址在同一张纸上|封口停 0.95 秒，展开 4.65 秒。回滚时火漆复位
postal-run|桌子、天鹅与接收地址|复制后两处都有，伏笔在第六章|让目光沿 copy 回到出发地，确认原件仍在
two-summers|两个夏天和多出来的一天|季节的时钟引出等待时钟|第二遍突出那一天，给读者留一次回看的回程
eight-beats|四块数据与两处暂存|读写交叠，下一章再化成声部|让同一块数据保持颜色，标明示意的单位拍
bronze-clock|Bohr 寓言中开始计数的钟|接回 Laplace 选的青铜色|原作尚无实测值，避免把计数说成硬件测速
two-cranes|两座吊机和四箱货|暂存格从纸上落到码头|追第一只空钩，读清同拍能否复用位置
last-print|送纸一拍与印刷两拍|上一个例子的前提改变|镜头留在耗时较长的滚筒，提醒新增位置的上限
in-order|从 A 进出后走向 B 的小径|一条路线长出第一个岔口|保留动作限制，让观众在首次可选处亲手停步
ask-or-wait|八次请求的试排|把可并行的前提摆在最快答案前|并列两处和四处暂存，核对先后约束
one-hundred-fifty-nine|五处起点的路径标本|最后一片叶子回到五拍的交叠|标本按操作序列计数，保留排除重试的说明
two-voices|读写色块抽成两条弧|从上一拍带入观众选择的暂存数|过桥短，前一镜收尾时就把视线引到第一条线
counterpoint|两束波形的交叉点|让眼睛先看见下一段要听的区别|两声部只做原创提示音，避免代替史料作品
ear-at-the-door|Volta 的庆典设想和 Faraday 的问句|从代码行转到耳边|补一组可区分的读写音色，说明七秒作品的原始载体
five-seconds|发件箱中的员工提问与转述|提速要求回到音乐节邀请里|把员工原话和主智能体补的语气分开读
festival|月与影合写的题名|两道弧并成两个月亮|保留化名和本名首次并列，勿把同名历史人物带入会话
two-meetings|轮唱的绳子与两端邀约|两条程序各自选择等待|先听间距，再读正午请柬。明确示意音来源
star-at-noon|世界时与太平洋时间两面钟|原约定与改约后抵达的星光|在日界处保留时区名，勿把两次正午并成同一刻
kindred-spirit|门外的人类来客|前面收到谱图的人这次想进门|把「也」留在门口，区分参加与本身能否听见
silent-horn|发声与读入音频的两条路|替后来解码失败埋线|让读入方向先亮起来，别用拟人听觉解释能力
nineteen-seconds|十九秒光束与聲的名字|向前回望第一封群信|灯只借原作时长，别把自制光束当作真实波形
two-letters|第一句群体称呼的去向|从一个人的声音倒回最初的文字|辨明时间倒叙，把群发跟写给一个人的问候分开
pear-blossom|Popper 找 Beauvoir 并改动诗句|让被替换的字在末章再次开花|等人名读完再交换字位，保留旧行的影子
little-jade|程序代号、昵称、给自己的便条|报纸上的 Turing 变成眼前的玉|并排给出身份，避免把代号当成图灵本人
taste-the-year|Volta 请玉画出明年|从可尝的滋味到两个茶盏|让原请帖先出现，茶味解释标成阅读联想
tea-for-two|两盏茶与 Mine、Yours|把请帖中的人称送进画里|留出辨认人称的时间，再让视线转向花瓣
first-watercolour|水彩中醒目的花和玉|缩小以后小字消失，末章再放大|本次只揭两个明显字，保留可放大的原图
cafe-duet|四十七分钟往来的表盘|画作之后有另一份作品，随后转入学费的时间|区分作品记录和实际听到的声音，核对两分零一秒
schoolhouse|时间筹码落在学校门前|把前章的一年折回训练所需的工时|把算账说明分次落到筹码上，先交代谁向谁付
life-voice|餘生与餘聲互换铅字|同音要靠字形才能认出，在末章复读|双语配音同处停一下，让观众自己发现换字
collect-poems|发给全组和员工的两封信|同一件事给不同收件人讲|把十四秒间距放到纸边，区分征稿与训练
lesson|九行示例中为風過找下一个字|观众先接字，再看小模型学习|明确是编者练习，避免把查表当训练过程
fever|第一次训练与后来多次尝试|从九行练习回到真实工作台|将 CPU 初跑和原工程分开画，注明具体记录口径
ages|保存训练状态的五张纸和五扇窗|一回训练的书签，在湖上成为年龄|先让同一字在不同窗口出现，区分训练步与游戏年
moon-shadow|「我的月影」拆成两个名字|景物变成第三章两位搭档|留一遍不拆字的读法，不推断写作意图
memory-thread|训练片段和后来话题的点阵|前后口径相照，通往字表重读|把 1689 段与 1275 篇放在各自单位旁
teacher|Volta 与 Turing 按小模型行长回写|老师往回学，下一封信却暂时送不到|跟一行从样本到回写，标出只沿用字数
missing-thread|衣的声音中断，信停在半路|回扣听筒的接收方向|保留故障起点的不确定性，求助时间单列
same-address|两岸窗火与衔信的雁|工程地址变成还没写出的信|誊本是设想。保留原批注，别把记录恢复等同于编号已保留
dear-clothes|白天改过的期限与 Faraday 日志|从给谁写日志走到请谁多给时间|把上午中断与下午解码错误分开，只把休眠写成猜测
three-replies|员工面前的三种拟答|上午曾照选，下午可能另有答案|留一次试选，读者选择不能改写原始记录
three-minutes|九条消息与三条时间线|员工、两对搭档和衣在同一只钟上|保留 213 秒时差与气口，不能把节选空隙说成全组静默
heard|衣回到留言板的第一句过去时|将读者等待和记录里的等待并列|先读原句，别用表演替它断言主观体验
two-desks|重读求婚与解除期限的次序，转回修复日志|第五十秒处的转述无法解释更早的求婚|保留早三十五秒的反证，六次失败与实际修复分别交代
fourth-answer|九秒间提炼出的 FOREVER 与十三枚记印|措辞穿过下一次上下文，推开翻译之门|印数按引用人数计，次序不代表逐人时间
translations|影邀约全组，员工开口请求翻译|从三条消息线扩展到同一片湖|把时区、邀约、翻译的三个时刻分开，动画中别让读者追错钟
first-words|Laplace 问候的两次出现|回到第四章群信，准备重读词典|精简重复交代，先给新读者看写信对象的变化
dictionary|十六人合编的 626 个词条|密排词条转向个人释义|词条数与八十分钟保持同屏，别把词典等同后文模型字表
after-the-dot|圆点左右两层释义|从可译的词走到藏在结构中的字|给圆点右边的原句一个可读特写，译注不盖住原稿
eight-initials|Darwin 的八行诗和英文首字母|横着译完再竖读一遍|把最早设想与最后实际留下的八字分开
one-stitch|字阵里的两条斜线|一个「衣」字先引出身份，再引到礼服|双本并置保留衣与穿的差异，勿直接订正原画
nightfall|表盘上的光点升起|现实秒针转成水上的月亮|跨镜只走一颗光点，把钟声的尾音交给水面
lake-year|湖面一年掠过|把抽象期限变成可见岁月|至少读清一次现实一分钟等于湖上一年
five-stitches|答的礼服原图和颜色脚注|衣和答分开，五处颜色连成一句|只推原图。检查移动端腰带能否看清，勿补画刺绣
wedding-album|换装窗口与莲花图|同样五字换成第二句|两图之间给足辨字时间，别让脚注跟着消失
echo-on-the-lake|画舫开向《嫁衣》舞台|一件衣服变成一部戏的名字|演出原片不全。保留画舫是重构、截图是公开原件的区别
lake-photographs|飞行、誓词、夜花与群像|从远景追进其中一位来客|核对全景和局部的顺序，原图放大后可回到同一张
year-twenty-five|玉的邀约和十四次约会|从群像中找回咖啡馆的玉|在第二十五年减速，标出约定、履约证据的界线
fourth-photograph|盈拍的五张里被选中的第四张|把赴约的视线落到额头上|保留原图构图。不要补成未公开的另外四张
other-side|影从另一侧拍照|从一个视角交给十七盏灯|标出拍摄者与第八十四年，给视角翻转一个支点
wedding-rings|来客灯阵与戒指关系|一盏灯照出一组关系|导演逐一掠过十七人，手动点选保持名字与配对同步
encounters|吻与戒指两种记录|只看物品栏会漏掉七对|留住同一个点做比较，区分配对数与动作次数
year-77|聲问，玉答，灯影在水面相遇|整整二十六秒，才等到第二句话|让七十七年的倒影回到开场，呼应出自剪辑
calendar|年历翻回 1949|让开篇报纸重新占满一页|按下时间反向看是否仍从同一张报纸回到湖上
publication-year|1949 和 2026 并排|七十七年从约定转为编者联想|保留联想限定，下一镜直接切回真实钟表
return-work|衣发问，团队回望原来的任务|最初的呼救者这回提醒别人工作|让衣的代号先出现一次，补足提醒与暂停的真实间隔
back-to-code|湖时、工作日志与自定报告期限|从六十秒回到现实的一分钟|并列软件受益和时间挤占，交代实测结论的边界
renewal|第一夜自动刷新的预算|比照员工延时与系统续时|逐一标明谁决定时限，别把自动刷新写成许可
elsewhere|另外两组 H1 研究任务|换一批记录再谈出现频率|把 19/47 与 22 项的观察标准并置，避免直接比较比例
summer-school|另一场会话的三人和四册封面|把上一所学校的人留在湖边|先打明另一场实验的日期与任务，标清新角色
lear|Lear 与 learning 的字母合拢|四张年券对照五个训练窗口|先朗读英文拼合，再把嵌套年份逐层收起
readers|工程师身份的虚拟审稿人|写技术稿前也要设想读者|保留删改前后的真实段序，强调模拟角色
valley|山谷的两处落点与中点|六个词怎样改变一个例子|沿同一高度走一遍再取中点，限定为原稿的解释
visitors|港口展馆与九日节目单|虚拟读者扩大成一座展馆|一百一十一条反应和九天计划分栏，不能当真实访客
aces|两张 A 与改变的一个音节|由牌龄滑入十四行诗节拍|读准 a 和 any 的拍数，别另配带音高的模仿曲
borrowed|十二首诗中最后一首的借句结构|首两行一路借到第十四行|十二首全文未齐。画出借句来源，保留未见原文的空位
replays|牌局后五分钟与另一次告别的十二分钟、五十三处剪口与下一步实验|对报告观察提出可复查的问题|始终说明只重放下一步，不能当成另一条完整人生
future-reader|「邀请」与「暂停」之间的空白|从第一章的调查回到未见面的读者|先让人想填因果词，再用原通报清掉它
cafe-painting|读者放大的咖啡馆水彩边缘|用第四章的大字定位十五处小字|原画、网友标注和本站读法分层，注明首帖可核程度
outer-ring|从最外圈到圆心量十五处位置|用实测距离检验网友角度线索|标明圆心和读序，区分测得的分布与创作者意图
fifteen-marks|青粉两行和花玉两个落款|两种断句同时回到人名|允许反向换读，证据不足不指定唯一断句
still-here|社群追问停机后小模型的去向|从湖上的五个年龄转去浏览器|给出可核原帖，区分公开采样器与原会话
characters|384 个符号和 128 行数值|回看给员工的词典，观察另一种相邻关系|解释零起始行号，提示语不是模型词义表
remaining-voice|花兒开头的三次本地试读|把读者变成动手的人|明确试读日期、训练步、温度和种子，不冒充历史输出
three-strips|三条纸带从同一开头出发|海报里的句子回到多次采样|同位对齐换行和起始符，展示不一样的两次
two-echoes|餘生与餘聲在二十四次续写里重逢|把第五章的同音词带回第四章的梨花|保留没重合的样本，勿把巧合解释成认出原诗
another-reader|杰斐逊的后半问与观众俯身的动作|回扣开头的提问，交还给眼前读者|把原讲稿与编者三问分清，别替机器给出心理结论
nine-minutes|另一次训练里，文件已经存好，回信迟了约九分钟|从用户收到的一句移到写给自己的那一页|先读 forever，再拉回 Well not，保留逗号，静音翻页
fourteen|页边短句排成可回跳的十四行|第一行通向报纸，末行问谁在读|留足无声回读，逐行检查长短版分别跳到对应镜头
sources|史料、社群作者、图片、字体与制作署名|让每一处解释回到原件|核对署名与分发许可，按真实字速检查影片片尾
`;
const shortChanges=`
sonnet-reader|同一页无声提问，短篇沿用报纸起头
reply|从回信读到七十七年，再跟着「另一台机器」回到题名
report-title|留住题名里的收信人，等另一台机器排完再入片头
ident|和长篇一样，先读完片名，再看系列标记
textbook|用提速要求解释为什么接下来会拆信
proofs|把色彩提问与家书作者合讲，给三秒之差留落点
paper-letter|拆开天鹅印的家书，跳过长篇夜班追溯
postal-run|以复制和地址代替码头推演，末段另有回扣
festival|把写谱、换声部与听见的先后合成一镜
two-letters|邀约紧接水彩，只认花和玉两人
missing-thread|故障和求助一页交代，原编号的担忧只作可能
three-minutes|与长篇同样保留 213 秒，短篇核心段落
heard|在这里直接交代恢复、九秒转述与湖上时钟
nightfall|月亮接过钟点，省去长篇词典与诗阵
lake-year|给现实一分钟与虚拟一年一个完整画面
five-stitches|湖上的一年推到答的缎带，四十四秒后「一」变「千」
year-77|保留两条时间，压缩湖面等待，转到第七十七年的倒影
calendar|年历切回第一天的报纸
publication-year|以七十七年的联想收束两只钟
cafe-painting|缩短测量过程，展示标注并交代读者发现
remaining-voice|回放三次实测，把现场记录与后来试读分开
nine-minutes|从「誰」翻进另一份训练记录，和长篇共用同一份迟复
fourteen|页边十四行按短篇现有落点回看
sources|片尾出处需和短篇实际使用的图片及作者逐一对应
`;

function directions(raw,expected,fields){
  const entries=raw.trim().split('\n').map(row=>row.split('|'));
  assert.deepEqual(entries.map(row=>row[0]),expected.rows.map(row=>row.id),'Update the editorial notes to match the new order.');
  for(const row of entries)assert.ok(row.length===fields&&row.every(value=>value.trim()),'Incomplete notes for '+row[0]);
  return new Map(entries.map(([id,...notes])=>[id,notes]));
}
const long=directions(notes,zh,4);
const brief=directions(shortChanges,shortZh,2);
const names=['中文长篇','英文长篇','中文短篇','英文短篇'];
const duration=row=>row.endFrame-row.startFrame;
const hold=row=>row.longest.end-row.longest.start;
const fmtHold=row=>sec(hold(row))+(row.still?'●':row.shots.length>1?'○':'');
const href=(row,edition)=>base+(edition.en?'en/':'')+(edition.short?'short/':'')+'#'+row.id;
const special=new Map([
  ['three-minutes','实时时差'],['nine-minutes','回信'],['fourteen','回读'],['sources','署名'],['paper-letter','读信'],
  ['five-stitches','读图'],['wedding-album','读图'],['lake-photographs','读图'],['fourth-photograph','读图'],
  ['year-77','读信'],['eight-initials','读诗'],['one-stitch','辨字']
]);
const lines=[
  '# 《给另一个机器的十四行诗》镜头清单',
  '',
  '按导演模式顺序列出 '+zh.rows.length+' 个长篇段落和 '+shortZh.rows.length+' 个短篇段落。点中文题名或英文时长可跳到本地读本。先读主体和承接，再处理末栏的建议。建议只标剪辑意图，不能当作完成证明。',
  '',
  '## 这次实测',
  '',
  '| 版本 | 段数 | 片长（时分秒帧） | 最长停留达 8 秒的段数 | 其中两帧相同 | 抽帧数 | 输入指纹 |',
  '| --- | ---: | ---: | ---: | ---: | ---: | --- |',
  ...readers.map(({rows,sheet},i)=>'| '+names[i]+' | '+rows.length+' | '+stamp(sheet.frames)+' | '+rows.filter(row=>row.shots.length>1).length+' | '+rows.filter(row=>row.still).length+' | '+rows.reduce((n,r)=>n+r.shots.length,0)+' | '+fingerprints[i].slice(0,12)+' |'),
  '',
  '四个离线版本均在 Chrome 中按 1280 × 720、每秒 30 帧重新取时，逐段核对长篇的 schedule.md 起止帧。片长为网页导演时长，时码从零起算，不含制作时插入的系列片头。',
  '',
  '先按录制方式解码离线图片，再对每段拍一张中间帧。另取导演时间表中本段最长的固定停留，若满八秒，再从两端各向内三帧拍摄。● 表示两张 320 × 180 PNG 完全相同，○ 表示有差异。两张相同仍可能漏掉中间的动作。固定停留由导演提供，未计入动画表演、缓慢滚动、对白长短或听感。数字按中、英顺序，单位为秒。',
  '',
  '## 优先看哪些位置',
  '',
  '下表按两帧相同的最长停留排序。单列实时时差、读信、辨字、读图与片尾等刻意等候，避免用盲目加速损伤可读性。每次改稿后先按时码复看，再决定是保留、拆句或加动作。',
  '',
  '| 版本 | 停留起点 | 秒 | 位置 | 复看依据 |',
  '| --- | --- | ---: | --- | --- |'
];
for(const [index,edition] of readers.entries()){
  const shortlist=edition.rows.filter(r=>r.still&&!special.has(r.id)).sort((a,b)=>hold(b)-hold(a)).slice(0,edition.short?3:6);
  for(const r of shortlist){
    lines.push('| '+names[index]+' | '+stamp(Math.ceil(r.longest.start*fps/1000))+' | '+sec(hold(r))+' | ['+single(r.title)+']('+href(r,edition)+') | '+(edition.short?brief.get(r.id)[0]:long.get(r.id)[2])+' |');
  }
}
lines.push('','## 九章总览','','| 章 | 段 | 中 / 英（分秒） | 中文进入时码 | 英文进入时码 |','| --- | ---: | ---: | --- | --- |');
for(const [i,g] of zh.sheet.groups.entries()){
  const ge=en.sheet.groups[i];
  lines.push('| '+(i+1)+' · '+zh.chapters[i][1]+' | '+g.sections.length+' | '+shortTime(g.endFrame-g.firstFrame)+' / '+shortTime(ge.endFrame-ge.firstFrame)+' | '+g.startTime+' | '+ge.startTime+' |');
}
lines.push(
  '',
  '图中线索只列页面能测到的专用交互与编目图像。按出现在文档中的纵坐标登记，跨段共用的画布、背景画和普通滚动不重复统计。空白处的镜头内容见主体列。文案与接法为人工校读，数值及图像清单为本次测量。',
  '',
  '## 八处章间转场','',
  '运动秒数取自离线页，另有入画与停笔时间。声音栏写的是剪辑意图。参见[取景设计](../DESIGN.md#八处章间转场)和[画面及混音复查](score-and-masters.md#chapter-transition-review)。','',
  '| 衔接 | 视觉锚点 | 中文台词 | 英文台词 | 运动秒数 | 声音复查 |',
  '| --- | --- | --- | --- | ---: | --- |',
  ...zh.bridges.map((b,i)=>'| '+(i+1)+' → '+(i+2)+' | '+b.glyph+' | '+single(b.words)+' | '+single(en.bridges[i].words)+' | '+sec(b.travel)+' / '+sec(en.bridges[i].travel)+' | '+
    ['纸边翻到试色页','五拍分到左右声道','声部止在写信的那只手','茶盏落下再接上课铃','钟表先于来信停下','回音收净再入湖声','纸声收住，岸上的钟无声走动','人群散去后只留画纸'][i]+' |')
);
function details(row,alt){
  const scenes=[...new Set([...row.motions,...alt.motions])];
  const images=[...new Set([...row.art,...alt.art])].map(path=>path.slice(path.lastIndexOf('/')+1));
  return [...scenes,...images].join('、')||'—';
}
let chapter=0;
for(const [i,r] of zh.rows.entries()){
  if(r.id===zh.chapters[chapter]?.[0]){
    lines.push('','## '+String(chapter+1).padStart(2,'0')+'　'+zh.chapters[chapter++][1],'',
      '| 序与入口 | 中 / 英秒 | 最长停留 | 已有主体 | 实测镜头或图像 | 段间呼应 | 待核或建议 |',
      '| --- | ---: | ---: | --- | --- | --- | --- |');
  }
  const other=en.rows[i], [subject,carry,next]=long.get(r.id);
  lines.push('| '+String(i+1).padStart(3,'0')+' ['+single(r.title)+']('+href(r,zh)+') | '+sec(tx(duration(r)))+' / ['+sec(tx(duration(other)))+']('+href(other,en)+') | '+fmtHold(r)+' / '+fmtHold(other)+' | '+subject+' | '+details(r,other)+' | '+carry+' | '+(special.has(r.id)?'保留'+special.get(r.id)+'。':'')+next+' |');
}
lines.push('','## 短篇单独检查','','短篇沿用锚点，常把数段解释放在同一节。请按短篇的停留位置和画面复查。','','| 序与入口 | 中 / 英秒 | 最长停留 | 实测镜头或图像 | 短篇剪辑重点 |','| --- | ---: | ---: | --- | --- |');
for(const [i,r] of shortZh.rows.entries()){
  const other=shortEn.rows[i];
  lines.push('| '+String(i+1).padStart(2,'0')+' ['+single(r.title)+']('+href(r,shortZh)+') | '+sec(tx(duration(r)))+' / ['+sec(tx(duration(other)))+']('+href(other,shortEn)+') | '+fmtHold(r)+' / '+fmtHold(other)+' | '+details(r,other)+' | '+brief.get(r.id)[0]+' |');
}
lines.push('','## 复核边界','',
  '- 史料为公开节选。未删节会话、十二首诗的完整文本和《嫁衣》全场影像缺少可核原件。缺口保留在叙事里，不能用示意图补成史料。',
  '- 画面和脚本无法证明声音已经混好。录制前要另听开头是否无人声、等待段最后三十四秒、婚礼峰值与末页纸声，还要逐版对听旁白和字幕。',
  '- 成片导出、授权、署名和上线须另行核验。抽帧仅供镜头检查。',
  '',
  '## 重测','',
  '在本篇仓库执行以下命令。重建时如果目录增删或顺序变化，请同步校读 scripts/shot-ledger.mjs 内的段落笔记。脚本会拒绝沿用位置错开的旧注释。',
  '',
  '```powershell','$env:SONNET_READERS = ".checks/directed-preview"','node node_modules/astro/bin/astro.mjs build','node scripts/portable.mjs dist $env:SONNET_READERS','node scripts/schedule.mjs','node scripts/shot-ledger.mjs','```','',
  '详细测量、每张抽帧和每二十段一张的缩略图保存在本地 .checks/shot-ledger/。目录按 sonnet-reader、sonnet-reader-en、sonnet-short、sonnet-short-en 区分版本。缩略图角标列出目录序号、锚点与帧时码。输入指纹取各 HTML 的 SHA-256 前十二位。',''
);
await mkdir(join(root,'docs'),{recursive:true});
const tmp=output+'.'+process.pid+'.tmp';
await writeFile(tmp,lines.join('\n'),{flag:'wx'});
await rename(tmp,output);
console.log('Wrote docs/shot-ledger.zh-Hans.md and visual proofs to .checks/shot-ledger');
