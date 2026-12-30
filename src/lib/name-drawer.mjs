// A cam with zero velocity at either stop. The bails lead the type by 4%.
function stroke(t, start, end) {
  if (t <= start) return 0;
  if (t >= end) return 1;
  const x = (t - start) / (end - start);
  return x * x * (3 - 2 * x);
}

export function mountNameDrawer(root) {
  const cabinet = root.querySelector('[data-nd-cabinet]');
  const choices = [...cabinet.querySelectorAll('[data-nd-choice]')];
  const beds = [...cabinet.querySelectorAll('[data-nd-bed]')];
  const panels = beds.map(bed => [...bed.querySelectorAll('[data-nd-panel]')]);
  let active = -1;
  let disposed = false;

  function paint(t) {
    if (disposed) return;
    t = Math.min(1, Math.max(0, t));
    const index = t < .33 ? 0 : t < .67 ? 1 : 2;
    if (active !== index) {
      active = index;
      choices[index].checked = true;
      for (const row of panels) {
        row.forEach((panel, i) => panel.setAttribute('aria-hidden', String(i !== index)));
      }
      cabinet.style.setProperty('--nd-running', 'visible');
    }

    cabinet.style.setProperty('--nd-light', String(t));
    const first = stroke(t, .21, .37);
    const last = stroke(t, .55, .71);
    const pulls = [1 - first, first - last, last];
    choices.forEach((choice, i) => {
      choice.parentElement.style.setProperty('--nd-pull', String(pulls[i]));
    });
    beds.forEach((bed, i) => {
      // The lower chase follows the upper one by one notch of the cam.
      const lag = i * .02;
      bed.style.setProperty('--nd-rise', String(stroke(t, .25 + lag, .39 + lag)));
      bed.style.setProperty('--nd-send', String(stroke(t, .59 + lag, .73 + lag)));
    });
  }

  // class-motion holds a manual pose until the next real scroll. Even a paint
  // at the same t must be able to restore the recorded pose, with no tween.
  const select = event => paint(Number(event.currentTarget.value) / 2);
  for (const choice of choices) {
    choice.addEventListener('input', select);
    choice.addEventListener('click', select); // also seat a partly open, checked drawer
  }

  function destroy() {
    disposed = true;
    for (const choice of choices) {
      choice.removeEventListener('input', select);
      choice.removeEventListener('click', select);
      choice.parentElement.style.removeProperty('--nd-pull');
    }
    cabinet.style.removeProperty('--nd-running');
    cabinet.style.removeProperty('--nd-light');
    beds.forEach((bed, i) => {
      bed.style.removeProperty('--nd-rise');
      bed.style.removeProperty('--nd-send');
      for (const panel of panels[i]) panel.removeAttribute('aria-hidden');
    });
  }

  return { paint, destroy };
}
