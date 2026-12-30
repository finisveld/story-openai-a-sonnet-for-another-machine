// Private full-resolution Sound takes live in .renders/score alongside their continuations.
// The reader and FFmpeg consume the same mastered loops. No generation service is used in a build.
import {execFileSync} from 'node:child_process';
import {mkdirSync} from 'node:fs';
const dir='public/openai-a-sonnet-for-another-machine/score';
mkdirSync(dir,{recursive:true});
const takes={
  study:['86s-7b9a754e91af',4,.09,2.2],
  night:['98s-cbb58ea41796',15,1.6,2],
  farewell:['120s-0dd707cf2440',7.5,.1,2],
  press:['8s-30e2d7c3e7dc',18,0.04,0.65],
  ink:['18s-85bc478c7bb1',9,0.12,0.8],
  pulse:['72s-2b17b746b2b3',1.5,0.2,0.75],
  call:['72s-4e1a58463773',-1,0.08,2.1],
  duet:['84s-8323c2b4f7f5',9,0.07,1.25],
  water:['36s-bc5ee42768ac',15,0.65,0.65],
  wedding:['92s-7e4271e5cc6f',-1,2.4,6.5]
};
for(const [key,[take,db,attack,release]] of Object.entries(takes)){
  const duration=key==='study'?82:parseInt(take);
  const source='.renders/score/music-'+take+'.wav';
  const filter='highpass=f=30,volume='+db+'dB,afade=t=in:d='+attack+',afade=t=out:st='+(duration-release)+':d='+release;
  // Let the pen give way to a still night. A bare 18-second foley loop distracts from a long letter.
  const filters=key==='ink'?['-i','.renders/score/music-'+takes.night[0]+'.wav','-filter_complex',
    '[0:a]'+filter+'[pen];[1:a]highpass=f=30,volume=14dB,afade=t=in:d=6,afade=t=out:st=95:d=3,adelay=3800:all=1[bed];[pen][bed]amix=inputs=2:normalize=0:duration=longest']:
    ['-af',filter,'-t',String(duration)];
  execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y','-i',source,...filters,'-ar','48000','-ac','2','-b:a','128k','-map_metadata','-1',dir+'/'+key+'.mp3'],{windowsHide:true});
}
console.log('Mastered',Object.keys(takes).join(', '));
