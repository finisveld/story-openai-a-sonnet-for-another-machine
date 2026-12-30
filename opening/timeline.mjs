import {pose, FPS, DURATION} from "./camera.mjs";

// Film only. The series ident is its own 96-frame source.
const read = DURATION * FPS;
const ident = 96;
const title = Math.round(FPS * 9.6);
const gate = (frame) => {
  const { x, y, zoom, roll, lift, shade } = pose(frame);
  return [x,y,zoom,roll,lift,shade,pose(frame+.5).x-pose(frame-.5).x];
};
function after(frame) {
  const t=frame/FPS;
  const x=Math.min(1,t/3.35);
  const p=1-x*x*x*(10+x*(6*x-15));
  const drift=(1-Math.cos(Math.PI*t/9.6))*.5;
  return [206*p, -111*p+28+7*drift, 1.035+.635*p-.05*drift, -.65*p,0,drift,0];
}
const sample=(count,fn)=>Array.from({length:count},(_,i)=>fn(i));
process.stdout.write(JSON.stringify({fps:FPS, opener:sample(read,gate), ident, outro:sample(title,after)}));
