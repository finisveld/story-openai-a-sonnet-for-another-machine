// Keyframes are [position in the shot, reading time, move to next position].
// Keep editorial time independent of the CSS length used for scrubbing.
export function placeOpening(en,initial,title,ident) {
  const shots=placeShots([
    [0,2450,1150,'sonnet-reader'],
    [.5,en?3660:3950,1770,'reply'],
    [.75,1430,1500,'interval'],
    // An actual cut. Hold the title through the last recorded frame.
    [1,3049,1,'report-title']
  ],initial,title-initial);
  shots.push({y:Math.round(ident),action:'ident',holdMs:0,travelMs:1600,linear:true});
  return shots;
}

export function shiftPlan(en,short) {
  const pause=(zh,english)=>Math.round((en?english:zh)*(short?.85:1));
  return [
    [0,pause(3000,3200),2350],
    [1,pause(4500,5050),3100],
    [2,pause(4140,4250),2100],
    [3,pause(4640,5510),2130],
    [4,pause(5300,5500),3000,'post-time'],
    [5,pause(5670,6230),1550,'draft-time'],
    [6,pause(7150,7460)]
  ];
}

export function waitPlan(short) {
  // Let the whole twenty-six seconds pass in the long cut. In the short
  // edition the two visible source times still give the uncut interval.
  return [[0,short?4500:6700,short?2650:19300,'proposal'],[1,4650,2550,'answer'],[2,3250]];
}

export function placeShots(plan,top,travel) {
  const last=plan.at(-1)[0];
  return plan.map(([mark,holdMs,travelMs,action='camera'])=>({
    y:Math.round(top+travel*mark/last),holdMs,travelMs,action
  }));
}

// Inverse of the reading cut's cubic ease. The seconds on the public
// records have equal lengths even during acceleration and braking.
export function secondAt(progress,seconds=3) {
  const p=Math.max(0,Math.min(1,progress));
  return Math.min(seconds,Math.floor((.5-Math.sin(Math.asin(1-2*p)/3))*seconds+.000001));
}
