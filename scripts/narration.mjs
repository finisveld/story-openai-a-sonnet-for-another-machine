// Scene-local VO windows. The picture owns the absolute clock, including the ident.
import {readFileSync} from 'node:fs';
import {narrationText} from './excerpts.mjs';
import {basename, dirname, join, resolve} from 'node:path';
import {editionFrames} from '../src/lib/edition-audit.mjs';

export const fps = 30;
export const firstIds = ['sonnet-reader', 'proofs', 'two-voices', 'two-letters', 'schoolhouse',
  'missing-thread', 'translations', 'return-work', 'cafe-painting'];

export function timecode(frame) {
  return [Math.floor(frame/108000), Math.floor(frame/1800)%60, Math.floor(frame/30)%60, frame%30]
    .map(n => String(n).padStart(2, '0')).join(':');
}

// Planning allowance, never a measurement of a performance.
export function deliverySeconds(line, en) {
  const han = line.match(/\p{Script=Han}/gu)?.length ?? 0;
  const words = line.match(/[\p{Script=Latin}\p{M}]+(?:[’'][\p{Script=Latin}\p{M}]+)*/gu) ?? [];
  const units = words.reduce((n, word) => n + (word === 'OpenAI' ? 3 :
    /^[A-Z]{2,}$/.test(word) ? word.length : 1), 0);
  const breaks = line.match(/[。！？.!?…]+|[、，,–—]/g) ?? [];
  const pause = breaks.reduce((n, mark) => n + (/[、，,]/.test(mark) ? .16 : .32), 0);
  return Math.ceil((han/(en ? 2.25 : 4) + units/2.25 + pause + .6) * 10 - 1e-8) / 10;
}

export function parseChapter(source, label) {
  const lines = source.trim().split(/\r?\n/);
  const heading = /^# (\d\d|S) · (.+)$/.exec(lines[0]);
  if (!heading) throw Error(label + ' needs a chapter heading');
  const scenes = [];
  for (const [i, raw] of lines.entries()) {
    const line = raw.trim();
    if (!i || !line) continue;
    const scene = /^## ([a-z0-9-]+)$/.exec(line);
    if (scene) {
      scenes.push({id:scene[1], note:'', cues:[]});
      continue;
    }
    const where = label + ':' + (i+1);
    const section = scenes.at(-1);
    if (!section) throw Error(where + ' expected a scene heading');
    if (line.startsWith('> ') && !section.cues.length && !section.note) {
      section.note = line.slice(2);
      continue;
    }
    const match = /^(\d+(?:\.\d)?)-(\d+(?:\.\d)?) \| ([^|\t]+)$/.exec(line);
    if (!match) throw Error(where + ' expected start-end | spoken line');
    section.cues.push({from:Number(match[1]), to:Number(match[2]), text:match[3].trim(), where});
  }
  return {number:heading[1], title:heading[2], scenes};
}

const quiet = new Set(['sonnet-reader','reply','report-title','ident','three-minutes','calendar','fourteen','sources']);

// Conservative editorial holds, in seconds from the scene's first frame.
// These include a little space around the three-second clock on the proof.
export function reserved(id, en, short) {
  if (quiet.has(id)) return [0,Infinity];
  if (id === 'year-77') return [short ? 13 : 33, Infinity];
  if (id === 'nine-minutes') return [27,Infinity];
  if (id === 'textbook') return short ? (en ? [29.5,33] : [28,31.5]) : (en ? [33,37] : [31,35]);
}

export function checkChapter(chapter, ranges, en, short) {
  const issues = [];
  const {number, scenes} = chapter;
  const startScene = short ? 0 : ranges.findIndex(r => r.id === firstIds[Number(number)-1]);
  const stop = short || number === '09' ? ranges.length : ranges.findIndex(r => r.id === firstIds[Number(number)]);
  const part = ranges.slice(startScene, stop);
  if (startScene < 0 || stop <= startScene || short !== (number === 'S') ||
      part.length !== scenes.length || scenes.some((s,i) => s.id !== part[i].id)) {
    throw Error('Chapter ' + number + ' must cover in order: ' + part.map(r => r.id).join(', '));
  }
  let previous = -fps;
  for (const [i,scene] of scenes.entries()) {
    const {id,cues,note} = scene;
    const range = part[i];
    const keep = reserved(id,en,short);
    Object.assign(scene,range);
    if (!cues.length && !note) issues.push(id + ' needs a reason for silence');
    for (const [j,cue] of cues.entries()) {
      const {from,to,text,where} = cue;
      const start = range.start + Math.round(fps*from);
      const end = range.start + Math.round(fps*to);
      const estimate = deliverySeconds(text,en);
      const key = (en ? 'EN-' : 'ZH-') + (short ? 'S' : 'F') +
        String(startScene+i+1).padStart(3,'0') + '-' + String(j+1).padStart(2,'0');
      Object.assign(cue,{start,end,estimate,key});
      const report = message => issues.push(where + ' ' + id + ' ' + message);
      if (end <= start || end > range.end) report('outside the scene ending at +' + ((range.end-range.start)/fps).toFixed(2));
      if (start-previous < fps) report('leave one second between takes');
      if (keep && to > keep[0] && from < keep[1]) report('voice in a reserved interval from +' + keep[0]);
      if (estimate*fps > end-start+1e-6) report('allow ' + estimate + 's in place of ' + ((end-start)/fps).toFixed(1) + 's');
      if (end-start > fps*23) report('split the take at a breath');
      if (!text || /[\d\[\]*#\x60]/u.test(text)) report('use speakable copy only');
      previous = end;
    }
  }
  return issues;
}

export function readChapter(path, dir) {
  const name = basename(path,'.md');
  const lang = basename(dirname(path));
  if (!['en','zh-Hans'].includes(lang)) throw Error('Unknown script language at ' + path);
  const en = lang === 'en';
  const short = name === 'short';
  const stem = (short ? 'sonnet-short' : 'sonnet-reader') + (en ? '-en' : '');
  const schedule = JSON.parse(readFileSync(join(dir,stem+'.chapters.json'),'utf8'));
  const ranges = editionFrames(schedule, fps);
  if (ranges.at(-1).end !== schedule.frames) throw Error(stem + ' frame count mismatch');
  const chapter = parseChapter(narrationText(readFileSync(path,'utf8')), path);
  if (chapter.number !== (short ? 'S' : name)) throw Error('Mismatched chapter heading in ' + path);
  const issues = checkChapter(chapter,ranges,en,short);
  return {chapter,issues,stem};
}

if (import.meta.main) {
  const [, , dir, ...selected] = process.argv;
  if (!dir) throw Error('Pass the directory with the four chapter schedules');
  const paths = selected.length ? selected : ['zh-Hans','en'].flatMap(lang =>
    [...firstIds.map((_,i) => '0'+(i+1)), 'short'].map(n => join('narration',lang,n+'.md')));
  for (const path of paths) {
    try {
      const {chapter,issues} = readChapter(path,resolve(dir));
      const cues = chapter.scenes.flatMap(s => s.cues);
      console.log(path,chapter.scenes.length,'scenes,',cues.length,'takes,',
        Math.round(cues.reduce((n,c) => n+c.estimate,0)),'estimated seconds');
      if (issues.length) {
        console.error(issues.join('\n'));
        process.exitCode = 1;
      }
    } catch (error) {
      console.error(error.message);
      process.exitCode = 1;
    }
  }
}
