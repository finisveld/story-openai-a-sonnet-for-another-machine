// A clock bead becomes the moon, then remains over the water for a year.
const night = $('#nightfall');
const nightSilk = $('.night-paint');
const tick = $('.last-tick');
const moon = $('#moon');
const lakeCaption = $('.evening');
function drawLake(u, t) {
  const d = (t-.5)*150;
  const seconds = Math.round(60*t);
  $('#lake-second').textContent = seconds;
  $('#lake-days').textContent = Math.round(365*seconds/60);
  moon.setAttribute('transform','translate('+d+' '+(-8-33*Math.sin(t*Math.PI))+')');
  $('#shimmer').setAttribute('transform','translate('+d+' 0)');
  night.style.setProperty('--dial', String(1-glide(u/.49)));
  night.style.setProperty('--dawn', String(glide((u-.09)/.77)));
  night.style.setProperty('--legend', String(glide((u-.57)/.43)));
  lakeCaption.style.visibility = u === 0 ? 'hidden' : '';
  // Turn the last clock bead into moonlight. The lake and the reflection
  // share one camera move between the first second and the last.
  nightSilk.style.setProperty('--crossing',String(glide(t)));
  nightSilk.style.setProperty('--rise',String(1-glide(u)));
  $('#shimmer').style.opacity=String(glide((u-.63)/.37));
  moon.style.opacity = u===1 ? '1' : '0';
  tick.style.visibility = u===1 ? 'hidden' : 'visible';
  if (u === 1) return;

  const box = $('.horizon').getBoundingClientRect();
  const a = $('.after-hours svg').getBoundingClientRect();
  const b = moon.firstElementChild.getBoundingClientRect();
  const r = blend(a.width*3.5/270,b.width/2,glide((u-.11)/.89));
  const x = blend(a.left+a.width*.5,b.left+b.width*.5,u) - box.left;
  const y = blend(a.top+a.height*19/270,b.top+b.height*.5,u) - box.top;

  tick.style.width = tick.style.height = (2*r)+'px';
  tick.style.transform = 'translate('+(x-r+Math.sin(Math.PI*u)*box.width*.09)+'px,'+(y-r-Math.sin(Math.PI*u)*box.height*.07)+'px)';
  tick.style.boxShadow = '0 0 '+(8+r*.6)+'px #ffe6a974';
}
