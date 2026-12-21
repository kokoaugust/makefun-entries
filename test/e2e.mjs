// Browser end-to-end checks + screenshot capture through headless
// Chromium (CDP). Serves the game over HTTP, flies it with real key
// events, reads the self-test results, and writes the four entry
// screenshots at 1280x720.
import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const CHROME = '/opt/meta-chromium/chrome';
const PORT = 9334;
const BASE = `file://${join(dirname(fileURLToPath(import.meta.url)), '..', 'game', 'index.html')}`;
const here = dirname(fileURLToPath(import.meta.url));
const shotsDir = join(here, '..', 'screenshots');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function connect(url) {
  const target = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' }).then((r) => r.json());
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  let id = 0;
  const pending = new Map();
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const mid = ++id;
    pending.set(mid, { resolve, reject });
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  ws.onmessage = (ev) => {
    const msg = JSON.parse(ev.data);
    if (msg.id && pending.has(msg.id)) {
      pending.get(msg.id).resolve(msg.result);
      pending.delete(msg.id);
    }
  };
  await send('Page.enable');
  await send('Runtime.enable');
  const evaluate = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, returnByValue: true });
    if (r?.exceptionDetails) throw new Error(`evaluate failed: ${expression}`);
    return r?.result?.value;
  };
  const key = async (code, keyName) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: 0 });
    await sleep(60);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: 0 });
  };
  const keyHold = async (code, keyName, ms) => {
    await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: keyName, windowsVirtualKeyCode: 0 });
    await sleep(ms);
    await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName, windowsVirtualKeyCode: 0 });
  };
  return { ws, send, evaluate, key, keyHold };
}

async function waitFor(page, expression, what, tries = 80) {
  for (let i = 0; i < tries; i++) {
    if (await page.evaluate(expression)) return;
    await sleep(200);
  }
  throw new Error(`timed out waiting for ${what}`);
}

function assert(cond, message) {
  if (!cond) throw new Error(`E2E assert: ${message}`);
  console.log(`ok - ${message}`);
}

const POLICY_FILE = '/var/lib/hatch-browser/rootfs-base/usr/share/hatch/chromium/webgl-allowed-domains.txt';
const POLICY_SHA = execSync(`sha256sum ${POLICY_FILE}`).toString().split(' ')[0];

const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  '--no-sandbox',
  '--disable-gpu',
  `--hatch-webgl-allowed-domains-file=${POLICY_FILE}`,
  `--hatch-webgl-allowed-domains-sha256=${POLICY_SHA}`,
  '--user-data-dir=/tmp/chrome-aurora-e2e',
  '--allow-file-access-from-files',
  '--window-size=1280,720',
  '--hide-scrollbars',
  'about:blank',
], { stdio: 'ignore' });

try {
  for (let i = 0; i < 40; i++) {
    try { await fetch(`http://127.0.0.1:${PORT}/json/version`); break; } catch { await sleep(250); }
  }

  // Self-tests inside the real browser build.
  for (const mode of ['win', 'crash', 'fuel', 'fastland']) {
    const page = await connect(`${BASE}?selftest=${mode}`);
    await waitFor(page, 'window.__selftestResult !== undefined', `selftest ${mode}`);
    const result = await page.evaluate('JSON.stringify(window.__selftestResult)');
    const parsed = JSON.parse(result);
    console.log(`selftest ${mode}:`, result);
    if (mode === 'win') assert(parsed.state === 'won' && parsed.deliveries === 5 && parsed.photos === 3, 'browser selftest win completes the route');
    else assert(parsed.state === 'lost', `browser selftest ${mode} loses`);
    page.ws.close();
  }

  // Keyboard flight: start, steer, drop, photo attempt, pause, resume, restart, mute.
  const page = await connect(`${BASE}`);
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
  await waitFor(page, 'window.__auroraState !== undefined', 'game boot');
  await page.key('Enter', 'Enter');
  await sleep(400);
  let state = await page.evaluate('JSON.stringify(window.__auroraState())');
  assert(JSON.parse(state).screen === 'flying', 'Enter starts the sortie');
  const z0 = JSON.parse(state).z;
  await page.keyHold('ArrowLeft', 'ArrowLeft', 500);
  await page.keyHold('ShiftLeft', 'Shift', 300);
  await page.key('Space', ' ');
  await page.key('KeyF', 'f');
  await sleep(600);
  state = await page.evaluate('JSON.stringify(window.__auroraState())');
  assert(JSON.parse(state).z > z0, 'plane advances under keyboard control');
  await page.key('KeyP', 'p');
  await sleep(150);
  const pausedZ = JSON.parse(await page.evaluate('JSON.stringify(window.__auroraState())')).z;
  await sleep(400);
  const pausedZ2 = JSON.parse(await page.evaluate('JSON.stringify(window.__auroraState())')).z;
  assert(pausedZ === pausedZ2, 'P pauses the world');
  await page.key('KeyP', 'p');
  await page.key('KeyM', 'm');
  await sleep(150);
  assert(JSON.parse(await page.evaluate('JSON.stringify(window.__auroraState())')).muted === true, 'M mutes');
  await page.key('KeyR', 'r');
  await sleep(300);
  state = JSON.parse(await page.evaluate('JSON.stringify(window.__auroraState())'));
  assert(state.screen === 'flying' && state.z < 400, 'R restarts the sortie');

  // Small viewport: touch controls appear, canvas still framed.
  await page.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true });
  await sleep(400);
  const touchDisplay = await page.evaluate("getComputedStyle(document.getElementById('touch-controls')).display");
  assert(touchDisplay === 'flex', 'touch controls show at 390px width');
  page.ws.close();

  // Entry screenshots.
  fs.mkdirSync(shotsDir, { recursive: true });
  const shots = JSON.parse(fs.readFileSync(join(here, '..', 'shots.json'), 'utf8'));
  for (const shot of shots) {
    const p = await connect(`${BASE}${shot.query}`);
    await p.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false });
    await waitFor(p, 'window.__shotReady === true', `shot ${shot.name}`);
    await sleep(350);
    const res = await p.send('Page.captureScreenshot', { format: 'jpeg', quality: 82 });
    const out = join(shotsDir, shot.name);
    fs.writeFileSync(out, Buffer.from(res.data, 'base64'));
    const size = fs.statSync(out).size;
    console.log(`${shot.name}: ${size} bytes`);
    assert(size <= 262144, `${shot.name} within 256 KiB`);
    p.ws.close();
  }
  console.log('E2E PASS');
} finally {
  chrome.kill('SIGKILL');
}
