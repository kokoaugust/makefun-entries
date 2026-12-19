// input.js — keyboard, mouse and touch controls for the Kestrel.
// The flight model reads one plain object each frame:
//   { pitch, roll, throttleDelta, airbrake }
// pitch +1 = climb, roll +1 = bank right. Discrete keys (pause, restart,
// mute) are reported through callbacks so main.js owns the game state.

export function createInput(callbacks) {
  const keys = new Set();
  const state = {
    pitch: 0,
    roll: 0,
    throttleDelta: 0,
    airbrake: false,
    mouseSteer: false,
    mouseX: 0, // -1..1 from screen centre
    mouseY: 0,
    touch: { pitch: 0, roll: 0, throttleDelta: 0, airbrake: false },
    virtual: null, // scripted input for self-tests: { pitch, roll, throttleDelta, airbrake }
  };

  function onKeyDown(event) {
    const code = event.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) {
      event.preventDefault();
    }
    if (event.repeat) return;
    keys.add(code);
    if (code === 'KeyP' || code === 'Escape') callbacks.onPauseToggle();
    if (code === 'KeyR') callbacks.onRestart();
    if (code === 'KeyM') callbacks.onMuteToggle();
    if (code === 'Enter' || code === 'Space') callbacks.onConfirm();
  }

  function onKeyUp(event) {
    keys.delete(event.code);
  }

  function onMouseMove(event) {
    const rect = callbacks.canvasRect();
    state.mouseX = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    state.mouseY = ((event.clientY - rect.top) / rect.height) * 2 - 1;
    state.mouseSteer = true;
  }

  function onMouseLeave() {
    state.mouseSteer = false;
  }

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('mousemove', onMouseMove);
  document.addEventListener('mouseleave', onMouseLeave);

  // Merge every source into the per-frame control object.
  function read() {
    if (state.virtual) return { ...state.virtual };
    let pitch = 0;
    let roll = 0;
    let throttleDelta = 0;
    if (keys.has('ArrowUp') || keys.has('KeyW')) pitch += 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) pitch -= 1;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight')) throttleDelta += 1;
    if (keys.has('ControlLeft') || keys.has('ControlRight')) throttleDelta -= 1;
    // W/S double as throttle trim when the pilot holds Shift: keep it simple —
    // arrows/WASD fly, Shift/Ctrl throttle, exactly as the briefing says.
    const airbrake = keys.has('Space');
    if (pitch === 0 && roll === 0 && state.mouseSteer) {
      roll = clampUnit(state.mouseX * 1.4);
      pitch = clampUnit(-state.mouseY * 1.2);
    }
    pitch += state.touch.pitch;
    roll += state.touch.roll;
    throttleDelta += state.touch.throttleDelta;
    return {
      pitch: clampUnit(pitch),
      roll: clampUnit(roll),
      throttleDelta: clampUnit(throttleDelta),
      airbrake: airbrake || state.touch.airbrake,
    };
  }

  function clampUnit(v) {
    return v < -1 ? -1 : v > 1 ? 1 : v;
  }

  // Touch buttons (shown on small screens) write into state.touch.
  function bindTouchButton(element, apply) {
    if (!element) return;
    const start = (event) => {
      event.preventDefault();
      apply(state.touch, true);
    };
    const end = (event) => {
      event.preventDefault();
      apply(state.touch, false);
    };
    element.addEventListener('touchstart', start, { passive: false });
    element.addEventListener('touchend', end, { passive: false });
    element.addEventListener('touchcancel', end, { passive: false });
    element.addEventListener('mousedown', start);
    element.addEventListener('mouseup', end);
    element.addEventListener('mouseleave', end);
  }

  return { read, state, bindTouchButton };
}
