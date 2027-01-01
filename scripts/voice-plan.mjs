// Only the text of a take goes to the speech service. Identical readings share a WAV.
import {createHash} from 'node:crypto';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {firstIds, fps, readChapter, reserved} from './narration.mjs';

export function takeId(words) {
  return createHash('sha256').update(words, 'utf8').digest('hex').slice(0,20);
}

// Apply literal pronunciation hints only to the recording. Keep quotations intact in subtitles.
export function reading(text, {lines = {}, phrases = {}} = {}) {
  if (Object.hasOwn(lines,text)) return lines[text];
  for (const [written,spoken] of Object.entries(phrases)) text = text.replaceAll(written,spoken);
  return text;
}

export function plan(dir, cache, language, name) {
  if (!['zh','en'].includes(language)) throw Error('Select zh or en');
  if (!['short', ...firstIds.map((_,i) => '0'+(i+1))].includes(name)) throw Error('Invalid chapter');
  const root = join('narration',language === 'zh' ? 'zh-Hans' : 'en');
  const readings = join(root,'readings.json');
  const overrides = existsSync(readings) ? JSON.parse(readFileSync(readings,'utf8')) : {};
  const {chapter,issues,stem} = readChapter(join(root,name+'.md'),dir);
  if (issues.length) throw Error(issues.join('\n'));
  const folder = join(cache,language);
  mkdirSync(folder,{recursive:true});
  for (const scene of chapter.scenes) {
    const keep = reserved(scene.id,language === 'en',name === 'short');
    scene.hold = keep?.map(n => Math.min(scene.end,scene.start + Math.round(n*fps)));
    for (const cue of scene.cues) {
      cue.spoken = reading(cue.text,overrides);
      if (cue.spoken !== cue.spoken.trim() || !cue.spoken || /[\n\r|]/.test(cue.spoken))
        throw Error('Invalid spoken copy for '+cue.key);
      cue.take = takeId(cue.spoken);
      const path = join(folder,cue.take+'.txt');
      if (!existsSync(path)) writeFileSync(path,cue.spoken,{flag:'wx'});
      if (readFileSync(path,'utf8') !== cue.spoken) throw Error('Unexpected text at '+path);
    }
  }
  const out = join(cache,language+'-'+name+'.json');
  writeFileSync(out,JSON.stringify({language,stem,fps,...chapter},null,2)+'\n');
  const cues = chapter.scenes.flatMap(s => s.cues);
  const pending = new Set(cues.filter(c => !existsSync(join(folder,c.take+'.wav'))).map(c => c.take));
  console.log(out, cues.length, 'cues,',pending.size,'new takes');
}

if (import.meta.main) {
  const [, , dir, cache, language, ...names] = process.argv;
  if (!names.length) throw Error('Pass the schedule and cache directories, language and chapters (01 to 09 or short)');
  for (const name of names) plan(dir,cache,language,name);
}
