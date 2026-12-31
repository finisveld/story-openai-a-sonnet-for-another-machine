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

export function placeShots(plan,top,travel) {
  const last=plan.at(-1)[0];
  return plan.map(([mark,holdMs,travelMs,action='camera'])=>({
    y:Math.round(top+travel*mark/last),holdMs,travelMs,action
  }));
}
