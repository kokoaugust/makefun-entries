// The Lantern Keeper — a spot-the-difference game.
// Two near-identical pictures sit side by side; click (or tab to, or steer the
// reticle to) a difference on either picture to mark it. Found differences get a
// red ring on both pictures, the counter of differences left ticks down, and a
// scene ends when every difference is found.

import { LEVELS } from "./scenes.js";
import { setSound, soundOn, sfxFind, sfxMiss, sfxHint, sfxComplete, sfxClick } from "./audio.js";

const $ = id => document.getElementById(id);
const stageL = $("stageL"), stageR = $("stageR");
const stages = [stageL, stageR];

let levelIdx = 0;
let found = new Set();
let misses = 0, score = 0, streak = 0, seconds = 0, timer = null;
let hintsLeft = 3, hintsUsed = 0;
let lensOn = false;
let reticle = { stage: stageR, x: 50, y: 50, visible: false };
let best = loadBest();

function loadBest() {
  try { return JSON.parse(localStorage.getItem("lantern-keeper-best") || "{}"); } catch { return {}; }
}
function saveBest() {
  try { localStorage.setItem("lantern-keeper-best", JSON.stringify(best)); } catch { /* offline play still works */ }
}
function fmt(s) { return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); }
function level() { return LEVELS[levelIdx]; }
function left() { return level().diffs.length - found.size; }

function renderHUD() {
  const L = level();
  $("levelChip").innerHTML = `Scene <b>${levelIdx + 1}</b> of ${LEVELS.length}`;
  $("leftNum").textContent = left();
  $("leftChip").childNodes[1].textContent = left() === 1 ? " difference left" : " differences left";
  $("foundChip").querySelector("b").textContent = `${found.size} / ${L.diffs.length}`;
  $("dots").textContent = L.diffs.map(d => found.has(d.id) ? "●" : "○").join("");
  $("timeChip").querySelector("b").textContent = fmt(seconds);
  $("missChip").querySelector("b").textContent = misses;
  $("scoreChip").querySelector("b").textContent = score;
  $("hintsLeft").textContent = hintsLeft;
  $("hintBtn").disabled = hintsLeft <= 0 || left() === 0;
  $("progressBar").style.width = (L.diffs.length ? (found.size / L.diffs.length) * 100 : 0) + "%";
}

function startTimer() {
  clearInterval(timer);
  timer = setInterval(() => { seconds++; $("timeChip").querySelector("b").textContent = fmt(seconds); }, 1000);
}

function ring(stage, d, cls = "ring") {
  const el = document.createElement("div");
  el.className = cls;
  el.style.left = d.x + "%"; el.style.top = d.y + "%";
  el.style.width = (d.r * 2.2) + "%"; el.style.aspectRatio = "1";
  stage.appendChild(el);
  return el;
}

function buildStage(stage, diffSet) {
  const L = level();
  stage.innerHTML = L.paint(diffSet);
  const lens = document.createElement("div");
  lens.className = "lens"; lens.setAttribute("aria-hidden", "true");
  stage.appendChild(lens);
  const ret = document.createElement("div");
  ret.className = "reticle"; ret.setAttribute("aria-hidden", "true");
  stage.appendChild(ret);
  L.diffs.forEach(d => {
    const b = document.createElement("button");
    b.className = "hotspot"; b.type = "button";
    b.style.left = d.x + "%"; b.style.top = d.y + "%";
    b.style.width = (d.r * 2.2) + "%"; b.style.aspectRatio = "1";
    b.setAttribute("aria-label", "possible difference: " + d.label.replace(/^the |^a |^one /, ""));
    b.dataset.id = d.id;
    b.addEventListener("click", ev => { ev.stopPropagation(); markFound(d); });
    stage.appendChild(b);
  });
  stage.onclick = ev => {
    const r = stage.getBoundingClientRect();
    const x = (ev.clientX - r.left) / r.width * 100, y = (ev.clientY - r.top) / r.height * 100;
    tryMark(stage, x, y);
  };
  stage.onpointermove = ev => moveLens(stage, ev);
  stage.onpointerleave = () => { stage.querySelector(".lens").style.display = "none"; };
}

function tryMark(stage, x, y) {
  const hit = level().diffs.find(d => !found.has(d.id) && Math.hypot(d.x - x, (d.y - y) * 1.33) < d.r * 1.6);
  if (hit) markFound(hit); else miss(stage, x, y);
}

function markFound(d) {
  if (found.has(d.id)) return;
  found.add(d.id);
  streak++;
  const gained = 100 + Math.min(streak - 1, 5) * 10;
  score += gained;
  ring(stageL, d); ring(stageR, d);
  stages.forEach(s => s.querySelectorAll(`[data-id="${d.id}"]`).forEach(b => b.remove()));
  sfxFind(streak);
  $("msg").textContent = `Found it — ${d.label}. +${gained}${streak > 1 ? ` (streak ×${streak})` : ""} · ${left()} to go.`;
  renderHUD();
  if (left() === 0) finishLevel();
}

function miss(stage, x, y) {
  misses++; streak = 0;
  score = Math.max(0, score - 15);
  sfxMiss();
  const m = document.createElement("div");
  m.className = "miss"; m.textContent = "✕";
  m.style.left = x + "%"; m.style.top = y + "%";
  stage.appendChild(m);
  setTimeout(() => m.remove(), 700);
  stage.classList.remove("shake"); void stage.offsetWidth; stage.classList.add("shake");
  $("msg").textContent = "Nothing different there. Keep looking…";
  renderHUD();
}

function starsFor() {
  if (misses === 0 && hintsUsed === 0) return 3;
  if (misses <= 3 && hintsUsed <= 1) return 2;
  return 1;
}

function finishLevel() {
  clearInterval(timer);
  const bonus = Math.max(0, 300 - seconds * 2) + (misses === 0 ? 150 : 0);
  score += bonus;
  const st = starsFor();
  const prev = best[levelIdx] || { stars: 0, score: 0 };
  best[levelIdx] = { stars: Math.max(prev.stars, st), score: Math.max(prev.score, score) };
  saveBest();
  sfxComplete();
  renderHUD();
  const last = levelIdx === LEVELS.length - 1;
  const allDone = LEVELS.every((_, i) => best[i]);
  $("ovTitle").textContent = last && allDone ? "Every scene complete! ✦" : "Scene complete!";
  $("ovStars").textContent = "★★★".slice(0, st) + "☆☆☆".slice(0, 3 - st);
  $("ovLine").textContent = `${level().name} — every difference found.`;
  $("ovDetail").textContent = `Time ${fmt(seconds)} · misses ${misses} · hints ${hintsUsed} · time bonus +${bonus} · total score ${score}`;
  $("ovBtn").textContent = last ? "Play again from scene 1" : "Next scene →";
  setTimeout(() => $("overlay").classList.add("show"), 450);
}

function loadLevel(i) {
  levelIdx = i;
  found = new Set(); misses = 0; seconds = 0; streak = 0;
  hintsLeft = 3; hintsUsed = 0;
  const L = level();
  $("nameL").textContent = L.name; $("nameR").textContent = L.name;
  buildStage(stageL, new Set());
  buildStage(stageR, new Set(L.diffs.map(d => d.id)));
  reticle = { stage: stageR, x: 50, y: 50, visible: false };
  $("msg").textContent = `Click a difference on either picture. ${L.diffs.length} are hiding in this scene.`;
  $("overlay").classList.remove("show");
  $("scenesOverlay").classList.remove("show");
  renderHUD(); startTimer();
}

// ---------- magnifier lens ----------
function moveLens(stage, ev) {
  if (!lensOn) return;
  const lens = stage.querySelector(".lens");
  const r = stage.getBoundingClientRect();
  const x = ev.clientX - r.left, y = ev.clientY - r.top;
  const zoom = 1.9, size = 150;
  lens.style.display = "block";
  lens.style.left = x + "px"; lens.style.top = y + "px";
  const svg = stage.querySelector("svg");
  if (!lens.firstChild || lens.dataset.level !== String(levelIdx) || lens.dataset.side !== (stage === stageL ? "L" : "R")) {
    lens.innerHTML = "";
    lens.appendChild(svg.cloneNode(true));
    lens.dataset.level = String(levelIdx);
    lens.dataset.side = stage === stageL ? "L" : "R";
  }
  const inner = lens.firstChild;
  inner.style.width = (r.width * zoom) + "px";
  inner.style.height = (r.height * zoom) + "px";
  inner.style.left = (-x * zoom + size / 2) + "px";
  inner.style.top = (-y * zoom + size / 2) + "px";
  reticle.stage = stage;
}

// ---------- keyboard reticle ----------
function drawReticle() {
  stages.forEach(s => { s.querySelector(".reticle").style.display = "none"; });
  if (!reticle.visible) return;
  const el = reticle.stage.querySelector(".reticle");
  el.style.display = "block";
  el.style.left = reticle.x + "%"; el.style.top = reticle.y + "%";
}

document.addEventListener("keydown", ev => {
  if ($("overlay").classList.contains("show") || $("scenesOverlay").classList.contains("show")) {
    if (ev.key === "Escape") { $("overlay").classList.remove("show"); $("scenesOverlay").classList.remove("show"); }
    return;
  }
  const step = ev.shiftKey ? 1.5 : 4;
  const k = ev.key;
  if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(k)) {
    ev.preventDefault();
    reticle.visible = true;
    if (k === "ArrowLeft") reticle.x = Math.max(1, reticle.x - step);
    if (k === "ArrowRight") reticle.x = Math.min(99, reticle.x + step);
    if (k === "ArrowUp") reticle.y = Math.max(1, reticle.y - step);
    if (k === "ArrowDown") reticle.y = Math.min(99, reticle.y + step);
    drawReticle();
  } else if (k === "Enter" && reticle.visible && document.activeElement === document.body) {
    tryMark(reticle.stage, reticle.x, reticle.y);
  } else if (k === "Tab") {
    // let Tab move between the two pictures' hotspots; keep the reticle out of the way
    reticle.visible = false; drawReticle();
  } else if (k.toLowerCase() === "h") {
    useHint();
  } else if (k.toLowerCase() === "m") {
    toggleLens();
  } else if (k.toLowerCase() === "r") {
    restart();
  } else if (k === "1" || k === "2") {
    reticle.stage = k === "1" ? stageL : stageR;
    reticle.visible = true; drawReticle();
  }
});

// ---------- controls ----------
function useHint() {
  const rest = level().diffs.filter(d => !found.has(d.id));
  if (!rest.length || hintsLeft <= 0) return;
  const d = rest[Math.floor(Math.random() * rest.length)];
  hintsLeft--; hintsUsed++; streak = 0;
  score = Math.max(0, score - 40);
  sfxHint();
  const p1 = ring(stageR, d, "pulse"), p2 = ring(stageL, d, "pulse");
  setTimeout(() => { p1.remove(); p2.remove(); }, 3100);
  $("msg").textContent = "Hint: look where the golden ring pulses.";
  renderHUD();
}
function toggleLens() {
  lensOn = !lensOn;
  $("lensBtn").textContent = lensOn ? "Magnifier: on" : "Magnifier: off";
  $("lensBtn").setAttribute("aria-pressed", String(lensOn));
  if (!lensOn) stages.forEach(s => { s.querySelector(".lens").style.display = "none"; });
  sfxClick();
}
function restart() {
  score = Math.max(0, score - found.size * 100);
  loadLevel(levelIdx);
}

$("hintBtn").addEventListener("click", useHint);
$("lensBtn").addEventListener("click", toggleLens);
$("restartBtn").addEventListener("click", restart);
$("soundBtn").addEventListener("click", () => {
  setSound(!soundOn());
  $("soundBtn").textContent = soundOn() ? "Sound: on" : "Sound: off";
  $("soundBtn").setAttribute("aria-pressed", String(soundOn()));
  sfxClick();
});
$("ovBtn").addEventListener("click", () => loadLevel(levelIdx === LEVELS.length - 1 ? 0 : levelIdx + 1));
$("ovReplay").addEventListener("click", restart);
$("ovScenes").addEventListener("click", openScenes);
$("scenesBtn").addEventListener("click", openScenes);
$("scClose").addEventListener("click", () => { $("scenesOverlay").classList.remove("show"); sfxClick(); });

function openScenes() {
  const grid = $("sceneGrid");
  grid.innerHTML = "";
  LEVELS.forEach((L, i) => {
    const b = best[i];
    const card = document.createElement("button");
    card.className = "sceneCard" + (i === levelIdx ? " current" : "");
    card.type = "button";
    card.innerHTML = `<b>${i + 1}. ${L.name}</b><span class="scMeta">${L.diffs.length} differences</span>` +
      `<span class="scStars">${b ? "★★★".slice(0, b.stars) + "☆☆☆".slice(0, 3 - b.stars) : "☆☆☆"}</span>` +
      `<span class="scMeta">${b ? "best score " + b.score : "not played yet"}</span>`;
    card.addEventListener("click", () => loadLevel(i));
    grid.appendChild(card);
  });
  $("scenesOverlay").classList.add("show");
  sfxClick();
}

// ---------- screenshot staging: ?shot=<name> walks the real game paths ----------
function stageShot(name) {
  const presets = {
    workshop: { level: 0, foundIds: ["moon", "cat", "mug"], seconds: 47, misses: 1, score: 320 },
    harbour: { level: 1, foundIds: ["beam", "flag"], seconds: 38, misses: 0, score: 210, lens: true },
    garden: { level: 2, foundIds: ["cloud", "apple", "butterfly", "flower"], seconds: 72, misses: 2, score: 415, hintId: "smoke" },
    market: { level: 3, foundIds: ["star", "cat", "jar"], seconds: 55, misses: 1, score: 330 },
    complete: { level: 3, foundIds: "all", seconds: 96, misses: 1, score: 1240 },
  };
  const p = presets[name];
  if (!p) return false;
  loadLevel(p.level);
  clearInterval(timer);
  seconds = p.seconds; misses = p.misses; score = p.score;
  const ids = p.foundIds === "all" ? level().diffs.map(d => d.id) : p.foundIds;
  ids.forEach(id => {
    const d = level().diffs.find(x => x.id === id);
    if (!d) return;
    found.add(id);
    ring(stageL, d); ring(stageR, d);
    stages.forEach(s => s.querySelectorAll(`[data-id="${id}"]`).forEach(b => b.remove()));
  });
  if (p.hintId) {
    const d = level().diffs.find(x => x.id === p.hintId);
    if (d) { ring(stageL, d, "pulse still"); ring(stageR, d, "pulse still"); }
    hintsLeft = 2; hintsUsed = 1;
    $("msg").textContent = "Hint: look where the golden ring pulses.";
  } else if (ids.length) {
    const lastD = level().diffs.find(x => x.id === ids[ids.length - 1]);
    $("msg").textContent = `Found it — ${lastD.label}. · ${left()} to go.`;
  }
  if (p.lens) {
    lensOn = true;
    $("lensBtn").textContent = "Magnifier: on";
    $("lensBtn").setAttribute("aria-pressed", "true");
    const d = level().diffs.find(x => x.id === "sail");
    const r = stageR.getBoundingClientRect();
    const ev = { clientX: r.left + r.width * d.x / 100, clientY: r.top + r.height * d.y / 100 };
    moveLens(stageR, ev);
  }
  renderHUD();
  if (p.foundIds === "all") {
    LEVELS.forEach((_, i) => { best[i] = { stars: 3, score: 900 }; });
    finishLevel();
    $("overlay").classList.add("show");
  }
  return true;
}

const shot = new URLSearchParams(location.search).get("shot");
if (!shot || !stageShot(shot)) loadLevel(0);
