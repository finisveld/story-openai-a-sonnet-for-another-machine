import assert from 'node:assert/strict';
import test from 'node:test';
import {chapterBindings, bindPortableChapters} from './chapter-bindings.mjs';
import {sceneSheets} from './scene-sheets.mjs';

const keys = ['</script>光', 'post', 'sound', 'names', 'pages', 'wait', 'lake', 'clock', 'end'];
const scenes = Object.fromEntries(keys.map((key, i) => [
  key, {code:'export const mount = () => '+i, mount:'mount'}
]));
const groups = sceneSheets(scenes, Object.fromEntries(keys.map((key, i) => ['part-'+i,[key]])));
const sheets = new Map(groups.map(({file,source})=>[file,source]));
const hosted = chapterBindings(groups, 'export function watchChapters(){}');
const load = code => import('data:text/javascript;base64,'+Buffer.from(code).toString('base64'));

test('the offline reader exposes every mount before the first synchronous frame', async () => {
  assert.ok(!hosted.includes('</script>'));
  const html = bindPortableChapters('/* story */\n'+hosted+'\nexport {__pressStart};', file=>sheets.get(file));
  assert.ok(html.startsWith('/* story */'));
  assert.doesNotMatch(html,/\/motion\/|watchChapters|import\(|<\/script>/);
  const {__pressStart} = await load(html);
  const roots = [{}];
  const dispose = ()=>{};
  let calls = 0;
  assert.equal(__pressStart(roots, (nodes,mounts) => {
    assert.equal(nodes,roots);
    assert.deepEqual([...mounts.keys()],keys);
    keys.forEach((key,i)=>assert.equal(mounts.get(key)(),i));
    calls++;
    return dispose;
  }),dispose);
  assert.equal(calls,1);
});

test('damaged markers and manifest entries fail before any reads', () => {
  const noReads = () => assert.fail('Unexpected file access');
  for(const html of ['', hosted+hosted, hosted.slice(4), hosted.slice(0,-1),
    '/* end chapter imports */'+hosted]) {
    assert.throws(()=>bindPortableChapters(html,noReads),/single chapter manifest/);
  }
  assert.throws(()=>bindPortableChapters(hosted.replace('__pressGroups','bad'),noReads),/Missing chapter entries/);
  const invalid = (rows, pattern) => assert.throws(
    ()=>bindPortableChapters(chapterBindings(rows,''),noReads),pattern);
  const rest = groups.slice(0,8);
  invalid(rest,/nine chapter/);
  invalid([...rest,groups[1]],/Duplicate chapter file/);
  invalid([...rest,{...groups[8],keys:['lake']}],/duplicate scene key/);
  invalid([...rest,{...groups[8],keys:null}],/Missing scene keys/);
  invalid([...rest,{...groups[8],file:'/private/other.js'}],/Invalid sheet path/);
});

test('copied or corrupted module bytes never enter the offline print', () => {
  assert.throws(()=>bindPortableChapters(hosted,()=>groups[0].source),/hash mismatch/);
  assert.throws(()=>bindPortableChapters(hosted,file=>sheets.get(file)+' '),/hash mismatch/);
});
