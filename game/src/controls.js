// controls.js — keyboard, mouse and touch input, gathered into one
// plain state object the physics step reads each frame.

export function createControls() {
  return {
    keys: new Set(),
    mouseSteer: null, // {x, y} in [-1, 1] while the pointer is down
    touch: { pitch: 0, roll: 0 },
    pressed: new Set(), // edge-triggered keys consumed by the game loop
  };
}

export function attachControls(controls, canvas, onFirstInput) {
  const press = (code) => {
    if (!controls.keys.has(code)) controls.pressed.add(code);
    controls.keys.add(code);
    if (onFirstInput) onFirstInput();
  };
  window.addEventListener('keydown', (event) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(event.code)) {
      event.preventDefault();
    }
    press(event.code);
  });
  window.addEventListener('keyup', (event) => controls.keys.delete(event.code));
  window.addEventListener('blur', () => controls.keys.clear());

  canvas.addEventListener('pointerdown', (event) => {
    controls.mouseSteer = pointerVector(canvas, event);
    if (onFirstInput) onFirstInput();
  });
  canvas.addEventListener('pointermove', (event) => {
    if (controls.mouseSteer) controls.mouseSteer = pointerVector(canvas, event);
  });
  window.addEventListener('pointerup', () => { controls.mouseSteer = null; });

  for (const button of document.querySelectorAll('[data-touch]')) {
    const name = button.getAttribute('data-touch');
    const set = (value) => {
      if (name === 'pitch-up') controls.touch.pitch = value;
      if (name === 'pitch-down') controls.touch.pitch = -value;
      if (name === 'roll-left') controls.touch.roll = -value;
      if (name === 'roll-right') controls.touch.roll = value;
      if (name === 'drop' && value) controls.pressed.add('Space');
      if (name === 'photo' && value) controls.pressed.add('KeyF');
      if (onFirstInput && value) onFirstInput();
    };
    button.addEventListener('pointerdown', (e) => { e.preventDefault(); set(1); });
    button.addEventListener('pointerup', () => set(0));
    button.addEventListener('pointerleave', () => set(0));
  }
}

function pointerVector(canvas, event) {
  const rect = canvas.getBoundingClientRect();
  const x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
  const y = ((event.clientY - rect.top) / rect.height) * 2 - 1;
  return { x: clampUnit(x), y: clampUnit(y) };
}

function clampUnit(v) {
  return Math.max(-1, Math.min(1, v));
}

export function readFlightInput(controls) {
  const k = controls.keys;
  let pitch = 0;
  let roll = 0;
  if (k.has('ArrowUp') || k.has('KeyW')) pitch += 1;
  if (k.has('ArrowDown') || k.has('KeyS')) pitch -= 1;
  if (k.has('ArrowLeft') || k.has('KeyA')) roll -= 1;
  if (k.has('ArrowRight') || k.has('KeyD')) roll += 1;
  let throttleDelta = 0;
  if (k.has('ShiftLeft') || k.has('ShiftRight')) throttleDelta += 1;
  if (k.has('ControlLeft') || k.has('ControlRight')) throttleDelta -= 1;
  if (controls.mouseSteer) {
    roll += controls.mouseSteer.x;
    pitch -= controls.mouseSteer.y;
  }
  pitch += controls.touch.pitch;
  roll += controls.touch.roll;
  return {
    pitch: clampUnit(pitch),
    roll: clampUnit(roll),
    throttleDelta,
    airbrake: k.has('KeyB'),
  };
}

export function consumePress(controls, code) {
  if (!controls.pressed.has(code)) return false;
  controls.pressed.delete(code);
  return true;
}
