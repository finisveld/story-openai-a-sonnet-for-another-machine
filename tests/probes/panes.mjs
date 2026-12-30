// Playwright serializes this function without its module scope.
export function probe() {
  const rail = document.querySelector('figure.class-stage [data-window-rail]');
  const stage = rail?.closest('figure.class-stage');
  if (!stage) return { found: false, issues: [], metrics: {} };

  const title = stage.querySelector('[data-window-title]');
  const scenes = Array.from(stage.querySelectorAll('[data-window-scene]'));
  const sceneCount = scenes.length;
  const buttons = Array.from(stage.querySelectorAll('[data-window-label]'));
  const enhanced = Boolean(stage.closest('[data-windows-ready]'));
  const viewport = {
    width: document.documentElement.clientWidth,
    height: document.documentElement.clientHeight,
  };
  const issues = [];
  const activeIndices = [];
  buttons.forEach((button, i) => {
    if (button.getAttribute('aria-current') === 'true') activeIndices.push(i);
  });
  const activeIndex = activeIndices.length === 1 ? activeIndices[0] : null;
  const metrics = {
    enhanced, viewport, sceneCount, buttonCount: buttons.length,
    activeIndices, activeIndex, titleMatches: null, title: null, buttonHits: [],
  };

  if (sceneCount !== 5) issues.push('scene-count');
  if (buttons.length !== 5) issues.push('button-count');
  if (!title) issues.push('missing-title');

  function visible(element, box) {
    return box.width > 0 && box.height > 0 &&
      element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  }

  // Measure text nodes only. A range over the whole subtree can include boxes
  // for inline elements; a single bilingual line can also have several runs.
  function lineBoxes(element) {
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    const runs = [];
    while (walker.nextNode()) {
      range.selectNodeContents(walker.currentNode);
      for (const rect of range.getClientRects()) {
        if (rect.width > 0 && rect.height > 0) runs.push(rect);
      }
    }
    const lines = [];
    for (const run of runs.sort((a, b) => a.top - b.top)) {
      const line = lines.at(-1);
      if (line && line.bottom - run.top > Math.min(line.bottom - line.top, run.height) / 2) {
        line.left = Math.min(line.left, run.left);
        line.right = Math.max(line.right, run.right);
        line.bottom = Math.max(line.bottom, run.bottom);
      } else {
        const { left, top, right, bottom } = run;
        lines.push({ left, top, right, bottom });
      }
    }
    return lines;
  }

  // Start at the parent of the measured content (the title for its text).
  // A line box is not a clip. Only intersect axes with clipping overflow.
  function clipBounds(parent) {
    const bounds = { left: 0, top: 0, right: viewport.width, bottom: viewport.height };
    const root = document.documentElement;
    for (let el = parent; el && el !== root; el = el.parentElement) {
      const css = getComputedStyle(el);
      if (css.display === 'inline' || css.display === 'contents') continue;
      if (css.overflowX === 'visible' && css.overflowY === 'visible') continue;
      // With visible root overflow the body's overflow applies to the viewport.
      if (el === document.body && getComputedStyle(root).overflow === 'visible') continue;
      const rect = el.getBoundingClientRect();
      // Client dimensions exclude borders and scrollbars. Map them back to
      // viewport coordinates in case the container is scaled.
      if (css.overflowX !== 'visible') {
        const scale = el.offsetWidth ? rect.width / el.offsetWidth : 1;
        const left = rect.left + el.clientLeft * scale;
        bounds.left = Math.max(bounds.left, left);
        bounds.right = Math.min(bounds.right, left + el.clientWidth * scale);
      }
      if (css.overflowY !== 'visible') {
        const scale = el.offsetHeight ? rect.height / el.offsetHeight : 1;
        const top = rect.top + el.clientTop * scale;
        bounds.top = Math.max(bounds.top, top);
        bounds.bottom = Math.min(bounds.bottom, top + el.clientHeight * scale);
      }
    }
    return bounds;
  }

  const normalize = value => (value ?? '').trim().replace(/\s+/gu, ' ');
  if (title) {
    const box = title.getBoundingClientRect();
    const heading = title.parentElement.getBoundingClientRect();
    const lines = lineBoxes(title);
    const bounds = clipBounds(title);
    const overflow = { left: 0, right: 0, top: 0, bottom: 0 };
    for (const line of lines) {
      overflow.left = Math.max(overflow.left, bounds.left - line.left);
      overflow.right = Math.max(overflow.right, line.right - bounds.right);
      overflow.top = Math.max(overflow.top, bounds.top - line.top);
      overflow.bottom = Math.max(overflow.bottom, line.bottom - bounds.bottom);
    }
    // The rail includes empty space around the moving windows. Only count a
    // collision where a visible window and a visible line meet on both axes.
    const tolerance = 2;
    const windowOverlaps = [];
    scenes.forEach((scene, index) => {
      const frame = scene.getBoundingClientRect();
      if (!visible(scene, frame)) return;
      const clip = clipBounds(scene.parentElement);
      const left = Math.max(frame.left, clip.left, bounds.left);
      const right = Math.min(frame.right, clip.right, bounds.right);
      const top = Math.max(frame.top, clip.top, bounds.top);
      const bottom = Math.min(frame.bottom, clip.bottom, bounds.bottom);
      lines.forEach((line, lineIndex) => {
        const width = Math.min(right, line.right) - Math.max(left, line.left);
        const height = Math.min(bottom, line.bottom) - Math.max(top, line.top);
        if (width > tolerance && height > tolerance) {
          windowOverlaps.push({ index, lineIndex, width, height });
        }
      });
    });
    metrics.title = {
      box: box.toJSON(), heading: heading.toJSON(), lineCount: lines.length, lines,
      bounds, overflow, windowOverlaps,
    };
    if (!visible(title, box) || !lines.length || !normalize(title.textContent)) {
      issues.push('title-not-visible');
    }
    if (Math.max(overflow.left, overflow.right) > tolerance) issues.push('title-overflow-x');
    if (Math.max(overflow.top, overflow.bottom) > tolerance) issues.push('title-overflow-y');
    if (windowOverlaps.length) issues.push('title-window-overlap');
  }

  // Before mount and after destroy the heading names the whole series. The
  // five captions are static and the numeral controls are deliberately hidden.
  if (!enhanced) return { found: true, issues, metrics };

  if (activeIndex === null) {
    issues.push('current-count');
  } else if (title) {
    const label = normalize(buttons[activeIndex].getAttribute('data-window-label'));
    metrics.titleMatches = label !== '' && normalize(title.textContent) === label;
    if (!metrics.titleMatches) issues.push('title-mismatch');
  }

  // Hit-test the center and the inner quadrants. Descendants are legitimate
  // targets. A button outside the sampled viewport is untested, not covered.
  const samples = [[.5, .5], [.25, .25], [.75, .25], [.25, .75], [.75, .75]];
  function hitState(button) {
    const box = button.getBoundingClientRect();
    if (!visible(button, box)) return 'hidden';
    let partial = false;
    for (const [fx, fy] of samples) {
      const x = box.left + fx * box.width;
      const y = box.top + fy * box.height;
      if (x < 0 || y < 0 || x >= viewport.width || y >= viewport.height) return 'offscreen';
      if (!button.contains(document.elementFromPoint(x, y))) {
        if (fx === .5) return 'covered';
        partial = true;
      }
    }
    return partial ? 'partial' : 'clear';
  }
  metrics.buttonHits = buttons.map(hitState);
  metrics.buttonHits.forEach((state, index) => {
    if (state !== 'clear' && state !== 'offscreen') issues.push(`button-${index}-${state}`);
  });
  return { found: true, issues, metrics };
}
