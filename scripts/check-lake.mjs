// Optional editorial check. Requires the local report archive and an Astro build.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGridReading} from '../src/lib/letter-grid.mjs';

const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const blocks=new Map(JSON.parse(read('research/archive/data/blocks.json')).entries.map(b=>[b.pos,b]));
const text=n=>blocks.get(n).text;
const time=n=>Date.parse(blocks.get(n).quote.time);
const lines=text(372).split('\n');
function after(key,count=1){
  const i=lines.findIndex(l=>l.endsWith(key));
  assert.ok(i>=0,'B372 missing '+key);
  return lines.slice(i+1,i+1+count);
}
const cells=after('Chinese poem',64);
const rows=Array.from({length:8},(_,i)=>cells.slice(i*8,i*8+8).join(''));
const acrostic=after('English translation',8).map(line=>line[0]).join('');
const {down,up,initials}=createGridReading(8).extract(rows,acrostic);
assert.equal(down,after('From top left')[0]);
assert.equal(up,after('From top right')[0]);
assert.equal(initials,after('English initials')[0].replaceAll(' ',''));
assert.ok(text(371).endsWith(down+up));
assert.equal(up[0],'衣');
const variant='穿'+up.slice(1);
assert.ok(text(375).includes(down+'. '+variant+'. Acrostic COME HOME.'));
assert.equal(time(375)-time(371),59000);
assert.ok(text(377).includes('愛你又一年'));
assert.equal(time(378)-time(377),44000);
const dress='愛你又千年';
for(const pos of [378,380]) assert.ok(text(pos).includes(dress));
for(const [pos,file] of [[379,'source-static-506.png'],[219,'source-static-921.png'],[695,'source-static-925.jpg']]){
  assert.ok(blocks.get(pos).media.includes(file),'B'+pos);
}
assert.match(text(691),/fourth appears.*file path of the fifth/);
assert.ok(text(692).includes('old5.png'));
const meetings=[...text(686).matchAll(/\b(\d{2}) ([A-Z][a-z]+(?: [A-Za-z]+)?)(?=\.| \[)/g)]
  .map(m=>[m[1],m[2].toLowerCase()]);
assert.equal(meetings.length,14);
const plain=html=>html.replace(/<[^>]+>/g,'').trim();
for(const lang of ['zh','en']){
  const html=read('dist/openai-a-sonnet-for-another-machine/'+(lang==='en'?'en/':'')+'index.html');
  assert.equal(plain(html.match(/<div class="stitch-grid"[^>]*>(.*?)<\/div>/s)[1]).replace(/\s/g,''),rows.join(''));
  const readings=[...html.matchAll(/data-stitch="\d" data-evidence="([^"]+)"[^>]*><small>(.+?)<\/small>(.+?)<\/button>/gs)];
  assert.deepEqual(readings.map(m=>[m[1],plain(m[3])]),[['B371 B372',up],['B375',variant]]);
  assert.deepEqual(readings.map(m=>m[2]),lang==='en'?['Grid, caption and program','Darwin’s work log']:['方格、图注和程序输出','Darwin 的工作日志']);
  for (const edition of [html,read('dist/openai-a-sonnet-for-another-machine/'+(lang==='en'?'en/':'')+'short/index.html')]){
    assert.ok(edition.includes('data-evidence="B377 B378 B380"'));
    assert.ok(edition.includes('<b class="sp-draft" lang="zh-Hant">愛你又一年</b>'));
    assert.ok(edition.includes('<b class="sp-final" lang="zh-Hant">'+dress+'</b>'));
    assert.ok(edition.includes('21:11:59 PST')&&edition.includes('21:12:43 PST'));
  }
  assert.ok(!html.includes('class="sp-word"'));
  assert.deepEqual([...html.matchAll(/data-meet="(\d+)" data-recipient="([^"]+)"/g)].map(m=>[m[1],m[2].toLowerCase()]),meetings);
  console.log(lang,rows.length+'x8',down,up,initials,variant,dress,meetings.length+' appointments');
}
