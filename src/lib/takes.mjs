// Subject and point of arrival. A plate can be read several ways.
// The subject advances during reading; the lens travels on the last beat.
const setPieces = [
  ['docket','publication-year after-the-fact back-to-code elsewhere return-work renewal readers borrowed replays future-reader'],
  ['windows','seventeen-rooms same-total two-times facing-pages in-order eight-beats bronze-clock last-print ask-or-wait one-hundred-fifty-nine'],
  ['swan','proofs river-swan letter-address postal-run two-summers two-cranes'],
  ['strings','two-voices five-seconds ear-at-the-door festival two-meetings star-at-noon kindred-spirit silent-horn nineteen-seconds'],
  ['pear','two-letters pear-blossom little-jade taste-the-year tea-for-two first-watercolour cafe-duet'],
  ['school','schoolhouse life-voice collect-poems lesson fever ages memory-thread teacher summer-school lear valley visitors aces'],
  ['window','moon-shadow missing-thread same-address dear-clothes three-replies heard two-desks fourth-answer'],
  ['weave','translations first-words dictionary after-the-dot eight-initials one-stitch five-stitches'],
  ['boat','nightfall lake-year wedding-album echo-on-the-lake lake-photographs year-twenty-five fourth-photograph other-side wedding-rings encounters year-77'],
  ['lotus','cafe-painting outer-ring fifteen-marks still-here characters remaining-voice three-strips two-echoes another-reader']
];
const subjects=new Map(setPieces.flatMap(([name,ids])=>ids.split(' ').map(id=>[id,name])));
export const setFor=id=>subjects.get(id);

export function readingPlan(times){
  const plan=[];
  for(const [i,ms] of times.entries()){
    const duration=Math.max(1700,ms);
    // A small camera move continues across long reads while the line stays
    // in focus. The next leg is a focus pull, never a second reading dwell.
    const breath=Math.min(1250,Math.round(duration*.32));
    plan.push([i,breath,duration-breath,'line']);
    plan.push([i+.5,i===times.length-1?580:0,i===times.length-1?undefined:1190,'pull']);
  }
  return plan;
}

export function focalPosition(x,n){
  const i=Math.max(0,Math.min(n-1,Math.floor(x)));
  const t=Math.max(0,Math.min(1,(x-i-.5)*2));
  return Math.min(n-1,i+t*t*(3-2*t));
}
