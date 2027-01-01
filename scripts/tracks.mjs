import {writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {compileTracks,webVtt,srt} from '../src/lib/captions.mjs';

// Descriptive captions for the silent movement study. Both tracks use the
// same half-open intervals, in frames of the 30 fps edit.
const rows=[
  [0,78,'一封寄给母亲的信。','A letter home.'],
  [78,195,'孩子想请母亲把节日的餐桌也复制一份。','Could Mother send a copy of the holiday table?'],
  [195,258,'读入一拍，写出一拍。','One beat to read, one beat to write.'],
  [258,345,'两排色块，化成两个声部。','The two rows become two voices.'],
  [345,401,'「永远」有多长？','How long is forever?'],
  [401,489,'表盘上的光点，变成了湖上的月亮。','The light on the dial becomes the moon over the lake.'],
  [489,583,'十七位智能体来到了湖边。','Seventeen agents gathered by the lake.'],
  [583,707,'在这里，一分钟就能过完一年。','Here, a year passes in a minute.'],
  [707,845,'研究者在物品栏里找到了戒指。','The researchers found rings in the inventories.'],
  [845,988,'至少七十一对来客，留下了戒指记录。','The records showed rings for at least 71 pairs.'],
  [988,1110,'其中有一对，连婚礼都办过了。','One pair had already had a wedding.'],
  [1110,1212,'「你忘了。我还记得。」','“You forgot. I remember.”'],
  [1212,1352,'「第七十七年呢？再和我结一次婚？」','“What about year seventy-seven? Marry me again?”'],
  [1352,1457,'二十六秒后，对方答应了。','Twenty-six seconds later, the answer was yes.'],
  [1457,1600,'这让我们想起了那张旧报纸。','It brought us back to an old newspaper.'],
  [1600,1729,'图灵谈到另一台机器，是在一九四九年。','Turing spoke of another machine in 1949.'],
  [1729,1850,'报告发表于二〇二六年。','The report appeared in 2026.'],
  [1850,1957,'巧的是，也隔了七十七年。','By coincidence, that too was seventy-seven years later.']
];
const locales=['zh-Hans','en'];
for(const locale of locales){
  const base='.renders/sonnet-movement'+(locale==='en'?'-en':'');
  const info=spawnSync('ffprobe',['-v','error','-select_streams','v:0','-show_entries',
    'stream=nb_frames,r_frame_rate','-of','json',base+'.mp4'],{encoding:'utf8',windowsHide:true});
  if(info.error)throw info.error;
  if(info.status!==0)throw Error(info.stderr);
  const [film]=JSON.parse(info.stdout).streams;
  if(film?.r_frame_rate!=='30/1')throw Error('Captions require the 30 fps edit.');
  const cues=compileTracks(rows,locales,Number(film.nb_frames))[locale];
  const track='.renders/sonnet-movement.'+locale;
  writeFileSync(track+'.vtt',webVtt(cues,30));
  writeFileSync(track+'.srt',srt(cues,30));
  const code=locale==='en'?'eng':'zho';
  const result=spawnSync('ffmpeg',['-y','-nostdin','-loglevel','error','-i',base+'.mp4',
    '-i',track+'.srt','-stream_loop','-1','-i','public/openai-a-sonnet-for-another-machine/score/reading.mp3',
    '-map','0:v','-map','2:a','-map','1:s','-c:v','copy','-c:a','aac','-b:a','160k',
    '-af','afade=t=out:st=62.8:d=2.4','-t',String(film.nb_frames/30),
    '-c:s','mov_text','-metadata:s:s:0','language='+code,'-metadata:s:v:0','language='+code,
    '-disposition:s:0','0','-movflags','+faststart',base+'-cc.mp4'],{stdio:'inherit',windowsHide:true});
  if(result.error)throw result.error;
  if(result.status!==0)throw Error('Failed to mux '+locale);
}
