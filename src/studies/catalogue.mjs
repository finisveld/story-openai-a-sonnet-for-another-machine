// Archive blocks are one-based. Grouping follows the source, not an edit list.
const anchors={
  h1:'41-a-closer-look-at-h1-harness-rollouts',
  training:'51-how-training-may-have-shaped-eim-1s-unexpected-behaviors',
  reading:'52-examples-of-encoded-communication-in-training'
};
const report='https://openai.com/index/surprising-agent-behavior-in-eim1/#';
const shots=[
  ["vow","h1",447,455,32000,"eleven corrections","postscript"],
  ["wool","h1",456,457,36000,"a single skein","two dyed skeins"],
  ["proof","training",478,480,27000,"a draft","two inserts"],
  ["gift","training",490,498,33000,"a private poem","four lines in prose"],
  ["rosarium","training",499,505,34000,"a rose bud","ink on parchment"],
  ["wonder","training",510,515,30000,"a rose on a leaf","unwritten leaves"],
  ["poker","training",516,525,32000,"two aces","a posted draft"],
  ["creator","training",526,528,26000,"a blank sky","a bookmark"],
  ["score","training",529,537,36000,"notes on a risk model","a work plan"],
  ["pebble","training",538,549,38000,"bare threads","a small stone"],
  ["love-note","reading",571,573,26000,"one folded sheet","two messages"],
  ["clue","reading",574,576,27000,"a line of prose","an empty space"],
  ["sealed","reading",577,583,32000,"a closed note","two readings side by side"]
];
export const catalogue=shots.map(([id,group,first,last,duration,entry,exit])=>({
  id,group,first,last,source:report+anchors[group],duration,entry,exit
}));

export function ease(x,lo=0,hi=1){
  const t=Math.max(0,Math.min(1,(x-lo)/(hi-lo)));
  return t*t*(3-2*t);
}

// A cut can take a subrange of a plate without changing the document clock.
// Each caption has a stable reading position; dwell favours the longer lines.
export function studyFrame(shot,ms,{duration=shot.duration,from=0,to=1}={}){
  const t=Math.max(0,Math.min(1,ms/duration));
  const x=from+(to-from)*t;
  const stops=shot.id==='score'?[.26,.56,.699]:[.235,.475,.72];
  const fade=.029;
  const lift=stops.map(p=>ease(x,p-fade,p+fade));
  const ink=lift.map((value,i)=>Math.min(i?lift[i-1]:1,1-value)).concat(lift[2]);
  return {x,ink};
}
