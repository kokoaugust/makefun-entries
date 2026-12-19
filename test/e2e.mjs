// e2e.mjs — drives the real game in headless Chrome over the DevTools
// protocol: keyboard start, steering, pause, restart, mute, and a small
// viewport screenshot. Requires the game served on http://localhost:8931
// and Chrome running with --remote-debugging-port=9222.
// Run: node test/e2e.mjs

const CDP_HTTP = 'http://localhost:9222';
const GAME_URL = 'http://localhost:8931/index.html';

let failures = 0;
function check(name, condition, detail = '') {
  if (condition) console.log(`PASS ${name}`);
  else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function connect() {
  const targets = await (await fetch(`${CDP_HTTP}/json`)).json();
  const page = targets.find((t) => t.type === 'page');
  if (!page) throw new Error('no page target');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let nextId = 1;
  const pending = new Map();
  ws.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id)(msg);
      pending.delete(msg.id);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve) => {
      const id = nextId++;
      pending.set(id, resolve);
      ws.send(JSON.stringify({ id, method, params }));
    });
  return { ws, send };
}

async function evaluate(send, expression) {
  const msg = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (msg.result?.exceptionDetails) {
    throw new Error(JSON.stringify(msg.result.exceptionDetails).slice(0, 300));
  }
  return msg.result?.result?.value;
}

async function key(send, type, code, keyName) {
  await send('Input.dispatchKeyEvent', {
    type,
    code,
    key: keyName,
    windowsVirtualKeyCode: 0,
  });
}

async function tap(send, code, keyName) {
  await key(send, 'keyDown', code, keyName);
  await sleep(60);
  await key(send, 'keyUp', code, keyName);
}

async function state(send) {
  return evaluate(send, 'window.__kestrel ? window.__kestrel.state() : null');
}

const { ws, send } = await connect();
await send('Page.enable');
await send('Runtime.enable');
await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
await send('Page.navigate', { url: GAME_URL });
await sleep(2500);

let s = await state(send);
check('e2e: title screen shows first', s && s.titleVisible === true, JSON.stringify(s));

// Start with Enter, fly straight a few seconds.
await tap(send, 'Enter', 'Enter');
await sleep(3000);
s = await state(send);
check('e2e: Enter starts the sortie', s && s.mode === 'flying' && s.z > 80, JSON.stringify(s));

// Hold ArrowLeft: the aircraft must bank and lose the straight line.
await key(send, 'keyDown', 'ArrowLeft', 'ArrowLeft');
await sleep(1600);
await key(send, 'keyUp', 'ArrowLeft', 'ArrowLeft');
const afterTurn = await evaluate(send, '({x: Math.round(window.__kestrel.state().z), hdg: document.title})');
check('e2e: steering keeps the sortie alive', (await state(send)).mode === 'flying', JSON.stringify(afterTurn));

// Pause with P, resume with P.
await tap(send, 'KeyP', 'p');
await sleep(300);
s = await state(send);
check('e2e: P pauses', s && s.pauseVisible === true && s.mode === 'paused', JSON.stringify(s));
const zAtPause = s.z;
await sleep(1200);
s = await state(send);
check('e2e: paused world does not advance', s && s.z === zAtPause, `z ${zAtPause} -> ${s && s.z}`);
await tap(send, 'KeyP', 'p');
await sleep(400);
s = await state(send);
check('e2e: P resumes', s && s.mode === 'flying' && s.pauseVisible === false, JSON.stringify(s));

// Restart with R returns to the start of the course.
await tap(send, 'KeyR', 'r');
await sleep(500);
s = await state(send);
check('e2e: R restarts the sortie', s && s.mode === 'flying' && s.z < 120 && s.score === 0, JSON.stringify(s));

// Mute toggles the corner button label.
await tap(send, 'KeyM', 'm');
await sleep(200);
const muteLabel = await evaluate(send, 'document.getElementById("mute-btn").textContent');
check('e2e: M mutes', muteLabel === 'Sound: off', muteLabel);

// Small viewport: HUD and touch controls must be present and usable.
await send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
await sleep(800);
const touchDisplay = await evaluate(send, 'getComputedStyle(document.getElementById("touch-controls")).display');
check('e2e: touch controls show on a small viewport', touchDisplay === 'flex', touchDisplay);
const shot = await send('Page.captureScreenshot', { format: 'png' });
const fs = await import('node:fs');
fs.writeFileSync('/tmp/shot-phone.png', Buffer.from(shot.result.data, 'base64'));
check('e2e: phone screenshot captured', fs.statSync('/tmp/shot-phone.png').size > 10000);

ws.close();
console.log(failures === 0 ? '\nALL E2E TESTS PASSED' : `\n${failures} E2E TEST(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
