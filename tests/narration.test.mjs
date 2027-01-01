import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkChapter, firstIds, parseChapter, reserved, timecode} from '../scripts/narration.mjs';
import {reading, takeId} from '../scripts/voice-plan.mjs';
import {duck} from '../scripts/voice-mix.mjs';
import {checkPart} from '../scripts/dub-film.mjs';

const load = (lang, file) => readFileSync(new URL('../narration/'+lang+'/'+file,import.meta.url),'utf8');
const extract = (lang, name) => parseChapter(load(lang,name+'.md'),name);

test('both performances cover the same ordered scenes and keep the silent cuts', () => {
  for (const short of [false,true]) {
    const chapters = short ? ['short'] : firstIds.map((_,i) => '0'+(i+1));
    const scripts = ['zh-Hans','en'].map(lang => {
      const readings = JSON.parse(load(lang,'readings.json'));
      const scenes = chapters.flatMap((name,i) => {
        const chapter = extract(lang,name);
        assert.equal(chapter.number,short ? 'S' : name);
        assert.equal(chapter.scenes[0].id,firstIds[i]);
        return chapter.scenes;
      });
      for (const {id,cues,note} of scenes) {
        if (reserved(id,lang === 'en',short)?.[0] === 0) assert.equal(cues.length,0,id);
        if (!cues.length) assert.ok(note,id);
        for (const {text} of cues) {
          const spoken = reading(text,readings);
          assert.ok(spoken.trim());
          assert.doesNotMatch(spoken,/[\r\n|\d#>]/);
          assert.match(takeId(spoken),/^[a-f0-9]{20}$/);
        }
      }
      return scenes.map(scene => scene.id);
    });
    assert.deepEqual(scripts[0],scripts[1]);
    assert.equal(new Set(scripts[0]).size,short ? 24 : 102);
    assert.equal(scripts[0].length,new Set(scripts[0]).size);
  }
});

test('absolute frames include the ident and the quotation stays separate from its reading', () => {
  const chapter = parseChapter('# S · Proof\n## ident\n> Hold\n## textbook\n> Read slowly\n1-6 | 衣春。','fixture');
  const ranges = [{id:'ident',start:450,end:498},{id:'textbook',start:498,end:2200}];
  assert.deepEqual(checkChapter(chapter,ranges,false,true),[]);
  const cue = chapter.scenes[1].cues[0];
  assert.equal(cue.start,528);
  assert.equal(timecode(cue.start),'00:00:17:18');
  assert.equal(timecode(108000),'01:00:00:00');
  assert.equal(reading(cue.text,{phrases:{'衣春':'意春'}}),'意春。');
  assert.equal(cue.text,'衣春。');
  assert.equal(cue.key,'ZH-S002-01');
  assert.notEqual(takeId(cue.text),takeId('意春。'));
});

test('misordered scenes, unmarked directions, held time and overshoots fail before recording', () => {
  const ranges = [{id:'textbook',start:0,end:1200}];
  const check = line => checkChapter(parseChapter('# S · Proof\n## textbook\n'+line,'fixture'),ranges,false,true);
  assert.throws(()=>check('Read softly'),/spoken line/);
  assert.throws(()=>check('## ident'),/in order/);
  assert.match(check('27-32 | A.').join(' '),/reserved/);
  assert.match(check('39-43 | A.').join(' '),/outside/);
  assert.match(check('1-5 | A.\n5.5-8 | B.').join(' '),/one second/);
  assert.match(check('1-5 | 42.').join(' '),/speakable/);
  assert.deepEqual(reserved('three-minutes',true,false),[0,Infinity]);
});

test('the score dips before speech, stays down between close lines and returns across the long hold', () => {
  const at = duck([{start:48000,end:96000},{start:144000,end:192000}]);
  assert.equal(at(0),1);
  assert.ok(at(36000)<1 && at(36000)>.59);
  for (const sample of [48000,120000,192000]) assert.ok(Math.abs(at(sample)-.59)<1e-9);
  assert.ok(at(228000)>.59 && at(228000)<1);
  assert.equal(at(288000),1);
});

test('local scene boundaries in the second part align to the uninterrupted voice clock', () => {
  const scenes = [{id:'a',start:0,end:101},{id:'b',start:101,end:151},{id:'c',start:151,end:201}];
  const part = {frames:100,chapters:[{id:'b',start:0,end:50},{id:'c',start:50,end:100}]};
  const recording = {from:'b',to:'c',startFrame:101,endFrame:201};
  assert.equal(checkPart(part,recording,scenes,101),201);
  assert.throws(()=>checkPart(part,recording,scenes,0));
  assert.throws(()=>checkPart(part,{...recording,endFrame:200},scenes,101));
  assert.throws(()=>checkPart(part,recording,[...scenes.slice(0,2),{...scenes[2],start:152}],101));
});
