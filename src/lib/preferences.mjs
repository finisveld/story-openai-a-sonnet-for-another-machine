// One non-modal popover anchored on its toggle. Pointer hover previews it.
// A click pins an open preview, a second click dismisses it.
// Mount with a wrapper containing the button and the panel.
// Each optional branch button is immediately followed by its own menu.
export function mountPreferences(root, button, panel, branches = []) {
  const doc = root.ownerDocument;
  const clock = doc.defaultView ?? { setTimeout, clearTimeout };
  const leaveDelay = 200;
  const removers = [];
  const items = Array.from(branches, trigger => ({ trigger, menu: trigger.nextElementSibling }));
  let mode;
  let mouseInside = false;
  let pressingInside = false;
  let active = null;
  let hovered = null;
  let branchPinned = false;
  let leaveTimer = null;
  let branchTimer = null;
  let blurTimer = null;

  function listen(node, type, handler, capture = false) {
    node.addEventListener(type, handler, capture);
    removers.push(() => node.removeEventListener(type, handler, capture));
  }

  function cancelLeave() {
    if (leaveTimer !== null) clock.clearTimeout(leaveTimer);
    leaveTimer = null;
  }

  function cancelBranchLeave() {
    if (branchTimer !== null) clock.clearTimeout(branchTimer);
    branchTimer = null;
  }

  function cancelBlur() {
    if (blurTimer !== null) clock.clearTimeout(blurTimer);
    blurTimer = null;
  }

  function expand(trigger, menu, open) {
    trigger.setAttribute('aria-expanded', String(open));
    menu.hidden = !open;
  }

  function setBranch(next, pinned = false) {
    cancelBranchLeave();
    if (active && active !== next) expand(active.trigger, active.menu, false);
    active = next;
    branchPinned = pinned;
    if (active) expand(active.trigger, active.menu, true);
  }

  function closeBranch(restoreFocus) {
    const { trigger } = active;
    setBranch(null);
    if (restoreFocus) trigger.focus({ preventScroll: true });
  }

  function setMode(next) {
    cancelLeave();
    cancelBlur();
    pressingInside = false;
    mode = next;
    if (mode === 'closed') {
      hovered = null;
      setBranch(null);
    }
    expand(button, panel, mode !== 'closed');
  }

  function close(restoreFocus = false) {
    if (mode === 'closed') return;
    setMode('closed');
    if (restoreFocus) button.focus({ preventScroll: true });
  }

  function enter(event) {
    // Keep mouseInside across a dismissal: only a fresh visit can preview again.
    if (event.pointerType !== 'mouse' || mouseInside) return;
    mouseInside = true;
    cancelLeave();
    if (mode === 'closed') setMode('preview');
  }

  function scheduleLeave() {
    if (mode !== 'preview' || mouseInside || leaveTimer !== null) return;
    leaveTimer = clock.setTimeout(() => {
      leaveTimer = null;
      if (!branchPinned && !panel.contains(doc.activeElement)) close();
    }, leaveDelay);
  }

  function leave(event) {
    if (event.pointerType !== 'mouse' || root.contains(event.relatedTarget)) return;
    mouseInside = false;
    hovered = null;
    scheduleBranchLeave();
    scheduleLeave();
  }

  function inBranch(item, target) {
    return item.trigger.contains(target) || item.menu.contains(target);
  }

  // Hover may replace or dismiss a preview, never an explicit selection.
  function updatePreview(next) {
    if (branchPinned || active?.menu.contains(doc.activeElement)) return;
    setBranch(next);
  }

  function scheduleBranchLeave() {
    if (!active || branchPinned || hovered === active || branchTimer !== null) return;
    branchTimer = clock.setTimeout(() => {
      branchTimer = null;
      updatePreview(null);
    }, leaveDelay);
  }

  // Capture non-bubbling boundaries. A gap isn't a sibling button, and moving
  // among links in the submenu isn't a new visit to its trigger.
  function branchEnter(event) {
    if (mode === 'closed' || event.pointerType !== 'mouse') return;
    enter(event); // Reaching a submenu also cancels the parent's leave deadline.
    const { target } = event;
    if (active && inBranch(active, target)) {
      hovered = active;
      cancelBranchLeave();
      return;
    }
    const item = items.find(item => item.trigger === target);
    if (item) {
      if (hovered === item) return; // Still over a trigger just dismissed by click/Esc.
      hovered = item;
      updatePreview(item);
    } else if (target.tagName === 'BUTTON') {
      hovered = null;
      updatePreview(null);
    }
  }

  function branchLeave(event) {
    if (event.pointerType !== 'mouse' || !hovered) return;
    if (event.target !== hovered.trigger && event.target !== hovered.menu) return;
    if (inBranch(hovered, event.relatedTarget)) return;
    hovered = null;
    scheduleBranchLeave();
  }

  function pointerDown(event) {
    if (!root.contains(event.target)) {
      close();
      return;
    }
    cancelBlur();
    pressingInside = true;
  }

  function endPress() {
    pressingInside = false;
  }

  function focusIn(event) {
    if (mode === 'closed') return;
    if (!root.contains(event.target)) return close();
    cancelBlur();
    if (panel.contains(event.target)) cancelLeave();
    else scheduleLeave();
    // Wait for the actual destination: trigger and links share a branch, but
    // tabbing to a sibling ends even a pinned selection without moving focus.
    if (!active) return;
    if (inBranch(active, event.target)) cancelBranchLeave();
    else setBranch(null);
  }

  function focusOut(event) {
    if (mode === 'closed') return;
    if (event.relatedTarget) {
      if (!root.contains(event.relatedTarget)) close();
      return;
    }
    // Pressing a non-focusable descendant can blur a control before click.
    // Otherwise let focus settle; a new focusin or activation supersedes this blur.
    if (pressingInside) return;
    cancelBlur();
    blurTimer = clock.setTimeout(() => {
      blurTimer = null;
      if (!root.contains(doc.activeElement)) close();
    }, 0);
  }

  function keyDown(event) {
    if (mode === 'closed') return;
    const from = event.target === doc ? doc.activeElement : event.target;
    if (event.key === 'Escape') {
      const restore = button.contains(from) || panel.contains(from);
      if (restore) event.preventDefault();
      if (active) closeBranch(restore);
      else close(restore);
      return;
    }
    if (!items.length || !panel.contains(from)) return;
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.key === 'ArrowLeft') {
      const item = items.find(item => item.trigger.contains(from));
      if (!item) return;
      event.preventDefault();
      setBranch(item, true);
      item.menu.querySelector('a[href]')?.focus({ preventScroll: true });
    } else if (event.key === 'ArrowRight' && active && inBranch(active, from)) {
      event.preventDefault();
      closeBranch(true);
    }
  }

  setMode('closed');
  for (const node of [root, button, panel]) {
    listen(node, 'pointerenter', enter);
    listen(node, 'pointerleave', leave);
  }
  if (items.length) {
    listen(panel, 'pointerenter', branchEnter, true);
    listen(panel, 'pointerleave', branchLeave, true);
  }
  for (const item of items) {
    expand(item.trigger, item.menu, false);
    listen(item.trigger, 'click', () => {
      if (mode === 'closed') return;
      if (item === active && branchPinned) setBranch(null);
      else setBranch(item, true);
      // Hiding the previous menu can itself blur its focused link.
      cancelBlur();
    });
  }
  // Native button activation covers mouse, touch and keyboard; keep normal Tab order.
  listen(button, 'click', () => {
    if (mode === 'pinned') close();
    else setMode('pinned');
  });
  listen(root, 'focusout', focusOut, true);
  listen(doc, 'focusin', focusIn, true);
  listen(doc, 'pointerdown', pointerDown, true);
  listen(doc, 'pointerup', endPress, true);
  listen(doc, 'pointercancel', endPress, true);
  listen(doc, 'keydown', keyDown, true);

  function destroy() {
    for (const remove of removers.splice(0)) remove();
    close();
  }

  return { close, destroy };
}
