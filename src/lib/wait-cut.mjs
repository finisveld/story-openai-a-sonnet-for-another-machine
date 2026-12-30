// The running clock in Dispatch keeps every second. These three close readings
// linger on selected instants. Only the positions, not the edit, encode time.
const clamp = x => Math.min(1, Math.max(0, x));
const ease = x => x * x * (3 - 2 * x);
export function readingPose(progress, points) {
  const u = Math.min(points.length - 1, Math.max(0, clamp(progress) * points.length - .5));
  const left = Math.floor(u), right = Math.min(points.length - 1, left + 1);
  const amount = ease(clamp((u - left - .16) / .68));
  return {
    index: Math.round(u),
    position: points[left] + (points[right] - points[left]) * amount,
    ink: 1 - .5 * (1 - Math.min(1, Math.abs(u - left - .5) * 9)),
  };
}
export function mountWaitCut(root) {
  const all = sel => Array.from(root.querySelectorAll(sel));
  const beats = all('[data-wc-pos]');
  const points = beats.map(node => Number(node.dataset.wcPos));
  const buttons = all('[data-wc-stop]');
  const notches = all('[data-wc-mark]');
  const needles = all('[data-wc-hand]');
  const deadlines = all('[data-wc-limit]');
  const words = all('[data-wc-word]');
  const plate = root.querySelector('[data-wc-type]');
  const tally = root.querySelector('[data-wc-records]');
  const rushes = all('[data-wc-ledge]');
  let previous = -1;
  function paint(t) {
    const {index, position, ink} = readingPose(t, points);
    root.style.setProperty('--wc-t', String(clamp(t)));
    root.style.setProperty('--wc-ink', String(ink));
    if (previous !== index) {
      previous = index;
      beats.forEach((line, i) => { line.hidden = i !== index; });
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
    }
    if (root.dataset.motion === 'borrowedtime') {
      const extended = ease(clamp((t - .34) / .12));
      deadlines[0].style.opacity = String(1 - extended);
      deadlines[1].style.opacity = String(extended);
      needles[0].setAttribute('transform', 'rotate(' + (position * 15 - 180) + ' 300 285)');
    } else if (root.dataset.motion === 'waitcut') {
      needles[0].setAttribute('transform', 'translate(' + (58 + position / 213 * 482) + ' 0)');
    } else {
      // The thirteen citations are a total, not a timeline. Never show a
      // partial number as if it were known at a particular instant.
      const echo = ease(clamp((t - .24) / .17));
      const close = ease(clamp((t - .59) / .13));
      plate.style.opacity = String(1 - close);
      plate.setAttribute('transform', 'translate(0 ' + (-28 + 74 * t) + ')');
      words[0].style.opacity = String(1 - echo);
      words[1].style.opacity = String(echo);
      tally.style.opacity = String(close);
      rushes.forEach((leaf,i) => leaf.style.opacity = String(clamp((t - .60) * 60 - i)));
    }
    for (const node of notches) {
      const offset = position - Number(node.dataset.wcMark);
      const halo = Math.max(0, 1 - Math.abs(offset) / (root.dataset.motion === 'waitcut' ? 5 : .6));
      node.setAttribute('opacity', String(offset < -.00001 ? .23 : .8 + .2 * halo));
      node.querySelector('circle')?.setAttribute('r', String(5 + 5 * halo));
    }
  }
  const choose = event => paint((buttons.indexOf(event.currentTarget) + .5) / buttons.length);
  buttons.forEach(button => button.addEventListener('click', choose));
  return {
    paint,
    destroy() { buttons.forEach(button => button.removeEventListener('click', choose)); }
  };
}
