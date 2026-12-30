const mix = (a, b, u) => a + (b - a) * u;
function fade(t, a, b) {
  const u = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

// All distances, including the parallax offsets, are in the engraver's coordinates.
// Pull back BEFORE crossing the street; a straight pan at tea-cup scale is too fast.
function view(t) {
  const porch = fade(t, 0, .14);
  const table = fade(t, .145, .442);
  const push = fade(t, .19, .525);
  const out = fade(t, .53, .665);
  const across = fade(t, .573, .735);
  const street = fade(t, .655, .77);
  const leave = fade(t, .819, .905);
  const back = fade(t, .837, .96);
  const home = fade(t, .894, .995);
  const x = mix(mix(mix(mix(590, 188, porch), 480, table), 1002, across), 480, back);
  const y = mix(mix(mix(264, 278, porch), 366, table), 337, across - back)
    - 46 * (out - street + leave - home);
  const z = mix(mix(1, 1.34, porch), 3.62, push) - 2.52 * (out - home) + .44 * (street - leave);
  return {
    x, y, z,
    // On narrow pages trim some street, but never crop either handle.
    crop: mix(mix(1.57, 1.06, push), 1.37, out - home),
    offset: 154 * (1 - porch),
    index: t < .305 ? 0 : t >= .642 && t < .902 ? 2 : 1,
  };
}

const stops = [.14, 1, .818];
const translate = (x, y) => `translate(${x}px, ${y}px)`;

export function mountTeaWindow(root) {
  const parts = new Map(Array.from(root.querySelectorAll('[data-tw]'), node => [node.dataset.tw, node.style]));
  const buttons = [...root.querySelectorAll('[data-tw-choice]')];
  const captions = [...root.querySelectorAll('[data-tw-caption]')];
  const move = (name, transform) => { parts.get(name).transform = transform; };
  const show = (name, amount) => { parts.get(name).opacity = String(amount); };
  let selected;

  function render(t, manual) {
    root.toggleAttribute('data-tw-manual', manual);
    const { x, y, z, crop, offset, index } = view(t);
    parts.get('fit').setProperty('--tw-crop', `scale(${crop}) translateX(${offset}px)`);
    move('lens', `scale(${z}) ${translate(-x, -y)}`);
    move('sky', translate(.17 * (x - 590), .26 * (y - 264)));
    move('roofs', translate(.09 * (x - 590), .14 * (y - 264)));
    move('bough', translate(-.23 * (x - 590), -.46 * (y - 264)));

    // Each cloud grows from its own rim. Nothing is integrated from previous frames.
    for (const [name, start, phase] of [['curl', .245, 0], ['plume', .324, 2]]) {
      const height = fade(t, start, start + .19);
      show(name, fade(t, start, start + .079));
      move(name, `skewX(${5 * Math.sin(24 * (t - 1) + phase)}deg) scaleY(${height})`);
    }

    const walk = fade(t, .558, .828);
    const stride = walk * Math.PI * 6;
    show('walker', fade(t, .557, .614));
    move('walker', translate(1182 - 288 * walk, 513 - 20 * walk - 3 * Math.sin(stride) ** 2));
    move('boot', `rotate(${17 * Math.sin(stride)}deg)`);
    move('lamp', `rotate(${9 * Math.sin(stride + .6)}deg)`);
    for (let i = 0; i < 3; i++) show(`light${i}`, fade(t, .677 + i * .045, .725 + i * .045));

    if (selected !== index) {
      selected = index;
      buttons.forEach((button, i) => button.setAttribute('aria-pressed', String(i === index)));
      captions.forEach((caption, i) => { caption.hidden = i !== index; });
    }
  }

  const choose = event => render(stops[buttons.indexOf(event.currentTarget)], true);
  for (const button of buttons) {
    button.disabled = false;
    button.addEventListener('click', choose);
  }
  return {
    // class-motion already filters stationary follow notifications after a click.
    // Even a repeated t must restore the director's pose when asked explicitly.
    paint(t) { render(Math.min(1, Math.max(0, t)), false); },
    destroy() {
      for (const button of buttons) {
        button.removeEventListener('click', choose);
        button.disabled = true;
      }
      root.removeAttribute('data-tw-manual');
    },
  };
}
