import test from 'node:test';
import assert from 'node:assert/strict';
import {titleBoundary} from './title-boundary.mjs';

const chapters=[
  {id:'sonnet-reader',start:0,end:10},
  {id:'reply',start:10,end:20},
  {id:'report-title',start:20,end:30},
  {id:'ident',start:30,end:78},
  {id:'textbook',start:78,end:88},
];

test('finds the existing report-title/ident frame boundary',()=>{
  assert.equal(titleBoundary(chapters),30);
  assert.deepEqual(chapters,[
    {id:'sonnet-reader',start:0,end:10},
    {id:'reply',start:10,end:20},
    {id:'report-title',start:20,end:30},
    {id:'ident',start:30,end:78},
    {id:'textbook',start:78,end:88},
  ]);
});

test('rejects missing title markers',()=>{
  assert.throws(
    ()=>titleBoundary(chapters.filter(({id})=>id!=='textbook')),
    /Missing report-title or textbook marker/,
  );
});

test('rejects reversed title markers',()=>{
  const reversed=[
    {id:'sonnet-reader',start:0,end:10},
    {id:'textbook',start:10,end:20},
    {id:'report-title',start:20,end:30},
  ];
  assert.throws(()=>titleBoundary(reversed),/markers are reversed/);
});

test('rejects missing or misplaced mark',()=>{
  const separated=chapters.map(c=>c.id==='ident'?{...c,id:'another'}:c);
  assert.throws(()=>titleBoundary(separated),/Expected adjacent/);
});

test('rejects an invalid frame layout',()=>{
  const gap=[
    {id:'sonnet-reader',start:0,end:10},
    {id:'report-title',start:12,end:20},
    {id:'textbook',start:20,end:30},
  ];
  assert.throws(()=>titleBoundary(gap),/Invalid chapter layout/);
  assert.throws(
    ()=>titleBoundary([{id:'report-title',start:0,end:10},{id:'textbook',start:10,end:10}]),
    /Invalid chapter layout/,
  );
});

test('requires the first chapter to start at frame zero',()=>{
  const shifted=chapters.map(({id,start,end})=>({id,start:start+1,end:end+1}));
  assert.throws(()=>titleBoundary(shifted),/first chapter must start at frame 0/);
});

test('rejects unsafe frame integers',()=>{
  const unsafe=chapters.map(chapter=>({...chapter}));
  unsafe[1].end=Number.MAX_SAFE_INTEGER+1;
  assert.throws(()=>titleBoundary(unsafe),/Invalid chapter layout/);
});

test('rejects an incomplete ident',()=>{
  const withIdent=[
    ...chapters.slice(0,3),
    {id:'ident',start:30,end:31},
    {id:'textbook',start:31,end:40},
  ];
  assert.throws(()=>titleBoundary(withIdent),/48-frame reader ident/);
});
