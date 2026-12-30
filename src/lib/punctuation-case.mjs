function ease(t, start, end) {
  if (t <= start) return 0;
  if (t >= end) return 1;
  const x = (t - start) / (end - start);
  return x * x * (3 - 2 * x);
}

// All channels are functions of travel alone. In particular, the two narrow
// lanes must stay compressed until they have completely passed each other.
function pose(t) {
  const pass = ease(t, .18, .318);
  return {
    lift: ease(t, .065, .185),
    pack: ease(t, .16, .43),
    pass,
    merge: ease(t, .318, .466),
    pinch: pass - ease(t, .392, .466),
    clear: ease(t, .54, .72),
    fly: ease(t, .54, .84),
    open: ease(t, .63, .81),
    ink: ease(t, .74, .84),
    stamp: ease(t, .84, .95),
    stop: ease(t, .065, .46) + ease(t, .54, .94),
  };
}

export function mountPunctuationCase(root) {
  const frame = root.querySelector('.pc-frame');
  const composition = root.querySelector('.pc-composition');
  const choices = [...root.querySelectorAll('.pc-choice')];
  const buttons = [...root.querySelectorAll('button.pc-step')];
  const names = Object.keys(pose(1));

  function select(index) {
    buttons.forEach((button, i) => {
      const active = i === index;
      if (choices[i].checked !== active) choices[i].checked = active;
      const pressed = String(active);
      if (button.getAttribute('aria-pressed') !== pressed) button.setAttribute('aria-pressed', pressed);
    });
  }

  function clearPose() {
    for (const name of names) composition.style.removeProperty(`--pc-${name}`);
  }

  function chooseStop(index, event) {
    // Stay on click: a touch that turns into a scroll must not set a stop.
    const touch = event.pointerType === 'touch' || event.sourceCapabilities?.firesTouchEvents;
    composition.setAttribute('data-pc-hand', touch ? 'touch' : '');
    select(index);
    clearPose(); // let :checked set the exact same stops as the no-script version
  }

  // The driver's capture listener sees the original click. Read the live
  // selection, including any intervening ruler choice or scroll paint.
  const signs = root.querySelectorAll('[data-pc-sign]');
  const toggleSign = event => chooseStop(choices[1].checked ? 2 : 1, event);
  for (const sign of signs) sign.addEventListener('click', toggleSign);

  const handlers = buttons.map((button, i) => {
    const choose = event => chooseStop(i, event);
    button.addEventListener('click', choose);
    choices[i].addEventListener('change', choose);
    return choose;
  });
  const initial = choices.findIndex(choice => choice.checked);
  select(initial < 0 ? 2 : initial);
  frame.setAttribute('data-pc-ready', '');

  return {
    paint(t) {
      // class-motion owns the scrollY guard. Even an identical t can be a
      // genuine seek after a click, so never short-circuit on the last time.
      composition.removeAttribute('data-pc-hand');
      const values = pose(t);
      select(Math.round(values.stop));
      for (const name of names) composition.style.setProperty(`--pc-${name}`, String(values[name]));
    },
    destroy() {
      for (const sign of signs) sign.removeEventListener('click', toggleSign);
      handlers.forEach((choose, i) => {
        buttons[i].removeEventListener('click', choose);
        choices[i].removeEventListener('change', choose);
      });
      composition.removeAttribute('data-pc-hand');
      frame.removeAttribute('data-pc-ready');
      select(2);
      clearPose();
    },
  };
}
