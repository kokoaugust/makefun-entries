// scene.js — the cabin in one frame, drawn every tick on canvas.
// Night outside the glass (moon, gorge, the tower with its signal flags),
// lamplight inside: route map, bench with its symbol dials, radio console,
// fuse box, and the roof hatch overhead. Hotspots are plain rectangles;
// main.js hit-tests them and panels.js draws the close-ups.

export const W = 1280;
export const H = 720;

export const HOTSPOTS = [
  { id: 'map', label: 'Route map', x: 52, y: 132, w: 206, h: 268 },
  { id: 'poster', label: 'Timetable poster', x: 52, y: 424, w: 206, h: 128 },
  { id: 'dial', label: 'Bench compartment — symbol dials', x: 318, y: 452, w: 452, h: 158 },
  { id: 'keypad', label: 'Radio console', x: 918, y: 408, w: 300, h: 202 },
  { id: 'fuse', label: 'Fuse box', x: 836, y: 286, w: 66, h: 104 },
  { id: 'hatch', label: 'Roof hatch & winch', x: 500, y: 8, w: 300, h: 128 },
  { id: 'window', label: 'The tower and its signal flags', x: 372, y: 96, w: 250, h: 250 },
];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function grad(ctx, x0, y0, x1, y1, stops) {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
}

// One glyph per dial symbol, drawn with paths so dials, map and panels
// all speak the same little language.
export function drawSymbol(ctx, name, x, y, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(2, size * 0.09);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  const s = size / 2;
  if (name === 'pine') {
    ctx.beginPath();
    ctx.moveTo(0, -s);
    ctx.lineTo(s * 0.62, -s * 0.1);
    ctx.lineTo(s * 0.3, -s * 0.1);
    ctx.lineTo(s * 0.78, s * 0.55);
    ctx.lineTo(-s * 0.78, s * 0.55);
    ctx.lineTo(-s * 0.3, -s * 0.1);
    ctx.lineTo(-s * 0.62, -s * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.fillRect(-s * 0.1, s * 0.55, s * 0.2, s * 0.45);
  } else if (name === 'wave') {
    for (const dy of [-s * 0.42, s * 0.05, s * 0.52]) {
      ctx.beginPath();
      ctx.moveTo(-s * 0.85, dy);
      ctx.bezierCurveTo(-s * 0.4, dy - s * 0.5, -s * 0.1, dy + s * 0.5, s * 0.35, dy);
      ctx.bezierCurveTo(s * 0.6, dy - s * 0.32, s * 0.75, dy - s * 0.1, s * 0.88, dy);
      ctx.stroke();
    }
  } else if (name === 'star') {
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? s : s * 0.45;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  } else if (name === 'moon') {
    ctx.beginPath();
    ctx.arc(0, 0, s * 0.85, Math.PI * 0.35, Math.PI * 1.65);
    ctx.arc(s * 0.42, 0, s * 0.68, Math.PI * 1.55, Math.PI * 0.45, true);
    ctx.closePath();
    ctx.fill();
  } else if (name === 'bell') {
    ctx.beginPath();
    ctx.moveTo(0, -s * 0.95);
    ctx.bezierCurveTo(s * 0.55, -s * 0.7, s * 0.6, 0, s * 0.85, s * 0.55);
    ctx.lineTo(-s * 0.85, s * 0.55);
    ctx.bezierCurveTo(-s * 0.6, 0, -s * 0.55, -s * 0.7, 0, -s * 0.95);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(0, s * 0.82, s * 0.18, 0, Math.PI * 2);
    ctx.fill();
  } else if (name === 'key') {
    ctx.beginPath();
    ctx.arc(-s * 0.42, 0, s * 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-s * 0.05, 0);
    ctx.lineTo(s * 0.9, 0);
    ctx.moveTo(s * 0.55, 0);
    ctx.lineTo(s * 0.55, s * 0.45);
    ctx.moveTo(s * 0.88, 0);
    ctx.lineTo(s * 0.88, s * 0.6);
    ctx.stroke();
  }
  ctx.restore();
}

function drawOutside(ctx, state, t) {
  // Sky, moon, stars.
  ctx.fillStyle = grad(ctx, 0, 0, 0, H, [[0, '#0a1430'], [0.55, '#16264e'], [1, '#233a63']]);
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = '#e9eefc';
  for (let i = 0; i < 130; i++) {
    const x = (i * 173.3) % W;
    const y = (i * 97.7) % 380;
    const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 0.7 + i * 1.7));
    ctx.globalAlpha = tw * 0.85;
    ctx.fillRect(x, y, i % 7 === 0 ? 2.4 : 1.4, i % 7 === 0 ? 2.4 : 1.4);
  }
  ctx.globalAlpha = 1;
  const moonGlow = ctx.createRadialGradient(1188, 92, 8, 1188, 92, 140);
  moonGlow.addColorStop(0, 'rgba(240,244,255,0.55)');
  moonGlow.addColorStop(1, 'rgba(240,244,255,0)');
  ctx.fillStyle = moonGlow;
  ctx.fillRect(1030, 0, 250, 240);
  ctx.fillStyle = '#f2f4e8';
  ctx.beginPath(); ctx.arc(1188, 92, 30, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(190,198,215,0.7)';
  ctx.beginPath(); ctx.arc(1176, 82, 6, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(1200, 104, 5, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.arc(1191, 76, 4, 0, Math.PI * 2); ctx.fill();

  // Far ridge, near ridge, gorge river far below.
  ctx.fillStyle = '#2c4470';
  ctx.beginPath();
  ctx.moveTo(0, 400);
  for (const [x, y] of [[140, 300], [300, 368], [470, 272], [640, 356], [820, 286], [990, 360], [1140, 300], [1280, 372]]) ctx.lineTo(x, y);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#dfe9f7';
  for (const [x, y] of [[470, 272], [820, 286], [1140, 300]]) {
    ctx.beginPath();
    ctx.moveTo(x - 34, y + 30); ctx.lineTo(x, y); ctx.lineTo(x + 34, y + 30);
    ctx.lineTo(x + 12, y + 22); ctx.lineTo(x, y + 32); ctx.lineTo(x - 14, y + 20);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = '#1b2c4e';
  ctx.beginPath();
  ctx.moveTo(0, 500);
  for (const [x, y] of [[200, 420], [430, 486], [660, 414], [900, 492], [1110, 428], [1280, 486]]) ctx.lineTo(x, y);
  ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(150,200,240,0.75)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(330, 720);
  ctx.bezierCurveTo(520, 620, 700, 660, 900, 590);
  ctx.bezierCurveTo(1030, 545, 1150, 570, 1280, 530);
  ctx.stroke();
  // Pine silhouettes on the near ridge.
  ctx.fillStyle = '#101f3a';
  for (let i = 0; i < 26; i++) {
    const x = 290 + i * 39 + ((i * 53) % 17);
    const y = 452 + ((i * 71) % 46);
    const hgt = 34 + ((i * 37) % 26);
    ctx.beginPath();
    ctx.moveTo(x, y - hgt); ctx.lineTo(x + 11, y); ctx.lineTo(x - 11, y);
    ctx.closePath(); ctx.fill();
  }

  // The tower ahead, cables running to it, signal flags in plain sight:
  // up, left, down, right — the hatch lever order, all night long.
  ctx.strokeStyle = 'rgba(220,230,250,0.85)';
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(640, 26); ctx.lineTo(452, 128); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(640, 44); ctx.lineTo(452, 146); ctx.stroke();
  ctx.strokeStyle = '#0d1830';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(424, 372); ctx.lineTo(444, 150);
  ctx.moveTo(492, 372); ctx.lineTo(466, 150);
  ctx.moveTo(432, 300); ctx.lineTo(484, 300);
  ctx.moveTo(438, 228); ctx.lineTo(478, 228);
  ctx.moveTo(430, 336); ctx.lineTo(486, 262);
  ctx.moveTo(486, 336); ctx.lineTo(430, 262);
  ctx.stroke();
  ctx.fillStyle = '#0d1830';
  ctx.fillRect(408, 128, 100, 16);
  ctx.beginPath(); ctx.arc(458, 128, 15, 0, Math.PI * 2); ctx.fill();
  const flags = [
    { dir: 'up', color: '#e4572e' },
    { dir: 'left', color: '#f2b134' },
    { dir: 'down', color: '#4ea8a0' },
    { dir: 'right', color: '#e8e3d5' },
  ];
  flags.forEach((flag, i) => {
    const fx = 398 + i * 42;
    const fy = 178 + Math.sin(t * 2.1 + i * 1.3) * 3;
    ctx.strokeStyle = '#0d1830';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(fx, 144); ctx.lineTo(fx, fy + 16); ctx.stroke();
    ctx.fillStyle = flag.color;
    rr(ctx, fx - 15, fy - 15, 30, 30, 4); ctx.fill();
    ctx.strokeStyle = '#16213c';
    ctx.fillStyle = '#16213c';
    ctx.lineWidth = 3.4;
    const a = { up: -Math.PI / 2, left: Math.PI, down: Math.PI / 2, right: 0 }[flag.dir];
    ctx.beginPath();
    ctx.moveTo(fx - Math.cos(a) * 8, fy - Math.sin(a) * 8);
    ctx.lineTo(fx + Math.cos(a) * 8, fy + Math.sin(a) * 8);
    ctx.stroke();
    ctx.beginPath();
    const hx = fx + Math.cos(a) * 10;
    const hy = fy + Math.sin(a) * 10;
    ctx.moveTo(hx, hy);
    ctx.lineTo(hx - Math.cos(a - 0.5) * 8, hy - Math.sin(a - 0.5) * 8);
    ctx.lineTo(hx - Math.cos(a + 0.5) * 8, hy - Math.sin(a + 0.5) * 8);
    ctx.closePath(); ctx.fill();
  });

  // Snow, drifting past the glass.
  ctx.fillStyle = 'rgba(245,248,255,0.9)';
  for (let i = 0; i < 90; i++) {
    const speed = 26 + (i % 5) * 9;
    const x = ((i * 149.7 + t * (14 + (i % 4) * 6)) % (W + 40)) - 20;
    const y = ((i * 83.1 + t * speed) % (H + 20)) - 10;
    ctx.globalAlpha = 0.25 + (i % 4) * 0.18;
    ctx.beginPath(); ctx.arc(x, y, 1.4 + (i % 3), 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  void state;
}

function drawCabinFrame(ctx, state, t) {
  // Interior walls: left panel wall, ceiling beam, floor.
  ctx.fillStyle = grad(ctx, 0, 0, 280, 0, [[0, '#4a3421'], [1, '#5d422a']]);
  ctx.fillRect(0, 0, 286, H);
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  for (let y = 96; y < H; y += 86) ctx.fillRect(0, y, 286, 3);
  ctx.fillStyle = grad(ctx, 0, 0, 0, 78, [[0, '#3c2a18'], [1, '#553c22']]);
  ctx.fillRect(0, 0, W, 72);
  ctx.fillStyle = '#2e2012';
  ctx.fillRect(0, 72, W, 8);
  // Window mullions over the glass band.
  ctx.fillStyle = '#4a3421';
  for (const x of [286, 618, 824, 1218]) ctx.fillRect(x, 72, 16, 372);
  ctx.fillRect(286, 436, W - 286, 14);
  ctx.fillStyle = 'rgba(255,214,140,0.10)';
  ctx.fillRect(302, 80, 316, 356);
  ctx.fillRect(634, 80, 190, 356);
  ctx.fillRect(840, 80, 378, 356);
  // Frost creeping in at the glass corners.
  ctx.fillStyle = 'rgba(230,240,255,0.07)';
  for (const [x, y] of [[302, 80], [618, 80], [840, 80], [1218, 80], [302, 436], [1218, 436]]) {
    ctx.beginPath(); ctx.arc(x, y, 26, 0, Math.PI * 2); ctx.fill();
  }
  // Floor boards and rug.
  ctx.fillStyle = grad(ctx, 0, 610, 0, H, [[0, '#5d422a'], [1, '#3c2a18']]);
  ctx.fillRect(0, 610, W, H - 610);
  ctx.strokeStyle = 'rgba(0,0,0,0.28)';
  ctx.lineWidth = 2;
  for (let x = 60; x < W; x += 118) {
    ctx.beginPath(); ctx.moveTo(x, 612); ctx.lineTo(x - 26, H); ctx.stroke();
  }
  ctx.fillStyle = '#7a2e2e';
  rr(ctx, 360, 632, 520, 66, 10); ctx.fill();
  ctx.strokeStyle = '#d9a441';
  ctx.lineWidth = 3;
  rr(ctx, 374, 642, 492, 46, 8); ctx.stroke();
  ctx.fillStyle = '#d9a441';
  for (let i = 0; i < 7; i++) drawSymbol(ctx, 'star', 420 + i * 66, 665, 20, '#d9a441');

  // Swinging lamp, the cabin's warm heart.
  const sway = Math.sin(t * 0.9) * 0.06;
  const lx = 762 + Math.sin(sway) * 78;
  const ly = 66 + Math.cos(sway) * 78;
  ctx.strokeStyle = '#241809';
  ctx.lineWidth = 4;
  ctx.beginPath(); ctx.moveTo(762, 66); ctx.lineTo(lx, ly); ctx.stroke();
  const glow = ctx.createRadialGradient(lx, ly + 16, 6, lx, ly + 16, 330);
  glow.addColorStop(0, 'rgba(255,196,96,0.42)');
  glow.addColorStop(1, 'rgba(255,196,96,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(lx - 340, ly - 200, 680, 560);
  ctx.fillStyle = '#8a5a24';
  ctx.beginPath();
  ctx.moveTo(lx - 34, ly + 22); ctx.lineTo(lx + 34, ly + 22); ctx.lineTo(lx + 14, ly - 8); ctx.lineTo(lx - 14, ly - 8);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.beginPath(); ctx.arc(lx, ly + 24, 11, 0, Math.PI * 2); ctx.fill();
  void state;
}

function drawMapAndPoster(ctx) {
  // Route map: the dial clue, framed on the left wall.
  ctx.fillStyle = '#2e2012';
  rr(ctx, 44, 124, 222, 284, 8); ctx.fill();
  ctx.fillStyle = '#efe3c2';
  rr(ctx, 54, 134, 202, 264, 5); ctx.fill();
  ctx.fillStyle = '#31456e';
  ctx.font = 'bold 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('KESTREL LINE', 155, 162);
  ctx.font = 'italic 12px Georgia, serif';
  ctx.fillStyle = '#6b5a3a';
  ctx.fillText('three stops, in order', 155, 182);
  ctx.strokeStyle = '#31456e';
  ctx.lineWidth = 3;
  ctx.setLineDash([7, 6]);
  ctx.beginPath();
  ctx.moveTo(155, 212);
  ctx.bezierCurveTo(96, 258, 214, 292, 155, 348);
  ctx.stroke();
  ctx.setLineDash([]);
  const stops = [
    ['pine', 'Pine Hollow', 155, 216],
    ['wave', 'Wave Bridge', 155, 284],
    ['star', 'Star Summit', 155, 352],
  ];
  for (const [sym, name, x, y] of stops) {
    ctx.fillStyle = '#fff8e2';
    ctx.beginPath(); ctx.arc(x, y, 21, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b98a2e'; ctx.lineWidth = 2.5; ctx.stroke();
    drawSymbol(ctx, sym, x, y, 26, '#31456e');
    ctx.fillStyle = '#31456e';
    ctx.font = 'bold 14px Georgia, serif';
    ctx.fillText(name, x, y + 38);
  }
  // Timetable poster under it.
  ctx.fillStyle = '#2e2012';
  rr(ctx, 44, 418, 222, 140, 8); ctx.fill();
  ctx.fillStyle = '#e8d9ae';
  rr(ctx, 54, 428, 202, 120, 5); ctx.fill();
  ctx.fillStyle = '#7a2e2e';
  ctx.font = 'bold 16px Georgia, serif';
  ctx.fillText('LAST CAR DOWN', 155, 456);
  ctx.fillStyle = '#31456e';
  ctx.font = '15px Georgia, serif';
  ctx.fillText('17:05 · 18:40 · 20:15', 155, 486);
  ctx.fillText('21:47 — car No. 4', 155, 512);
  ctx.strokeStyle = '#c0392b';
  ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.ellipse(155, 506, 86, 17, -0.03, 0, Math.PI * 2); ctx.stroke();
  ctx.font = 'italic 12px Georgia, serif';
  ctx.fillStyle = '#6b5a3a';
  ctx.fillText('mind the hatch, mind the flags', 155, 538);
}

function drawBench(ctx, state) {
  // Bench with cushion, backpack, thermos — and the compartment door
  // with its three symbol dials, lock number one.
  ctx.fillStyle = '#3c2a18';
  rr(ctx, 310, 540, 468, 78, 8); ctx.fill();
  ctx.fillStyle = '#6e4a2a';
  rr(ctx, 310, 516, 468, 34, 10); ctx.fill();
  ctx.fillStyle = '#7a2e2e';
  rr(ctx, 326, 492, 200, 34, 12); ctx.fill();
  rr(ctx, 542, 492, 200, 34, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,217,138,0.5)';
  ctx.lineWidth = 2;
  rr(ctx, 338, 500, 176, 18, 9); ctx.stroke();
  rr(ctx, 554, 500, 176, 18, 9); ctx.stroke();
  // Backpack and thermos left on the cushion.
  ctx.fillStyle = '#31556e';
  rr(ctx, 352, 436, 62, 66, 16); ctx.fill();
  ctx.fillStyle = '#26455c';
  rr(ctx, 364, 462, 38, 30, 8); ctx.fill();
  ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(383, 438, 15, Math.PI, 0); ctx.stroke();
  ctx.fillStyle = '#b8c4d4';
  rr(ctx, 700, 452, 22, 44, 6); ctx.fill();
  ctx.fillStyle = '#c0392b';
  rr(ctx, 700, 452, 22, 12, 5); ctx.fill();
  // Compartment door.
  const dx = 442; const dy = 548; const dw = 204; const dh = 62;
  ctx.fillStyle = state.benchOpen ? '#241809' : '#54391e';
  rr(ctx, dx, dy, dw, dh, 7); ctx.fill();
  ctx.strokeStyle = '#c9973f'; ctx.lineWidth = 2.5;
  rr(ctx, dx, dy, dw, dh, 7); ctx.stroke();
  if (state.benchOpen) {
    ctx.fillStyle = '#efe3c2';
    ctx.font = 'italic 14px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('empty but for dust', dx + dw / 2, dy + 38);
    ctx.fillStyle = '#6e4a2a';
    ctx.beginPath();
    ctx.moveTo(dx, dy); ctx.lineTo(dx - 34, dy + 12); ctx.lineTo(dx - 34, dy + dh - 6); ctx.lineTo(dx, dy + dh);
    ctx.closePath(); ctx.fill();
  } else {
    const names = ['pine', 'wave', 'star', 'moon', 'bell', 'key'];
    state.dial.forEach((v, i) => {
      const cx = dx + 42 + i * 60;
      ctx.fillStyle = '#1c1410';
      ctx.beginPath(); ctx.arc(cx, dy + dh / 2, 24, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#c9973f'; ctx.stroke();
      drawSymbol(ctx, names[v], cx, dy + dh / 2, 28, '#ffd98a');
    });
  }
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(state.benchOpen ? 'LOCK 1 · OPEN' : 'LOCK 1 · BENCH', 318, 642);
}

function drawConsole(ctx, state, t) {
  // Radio console and emergency locker, lock number two; fuse box beside
  // the door; the door itself, iced shut and going nowhere.
  ctx.fillStyle = '#3a2c1c';
  rr(ctx, 948, 108, 196, 502, 14); ctx.fill();
  ctx.fillStyle = 'rgba(160,200,240,0.16)';
  rr(ctx, 966, 128, 160, 210, 10); ctx.fill();
  ctx.strokeStyle = '#5d422a'; ctx.lineWidth = 6;
  rr(ctx, 966, 128, 160, 210, 10); ctx.stroke();
  ctx.fillStyle = 'rgba(235,245,255,0.55)';
  ctx.font = 'bold 19px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('ICED SHUT', 1046, 392);
  ctx.fillStyle = '#c9973f';
  ctx.beginPath(); ctx.arc(970, 430, 9, 0, Math.PI * 2); ctx.fill();

  // Fuse box.
  ctx.fillStyle = '#26324e';
  rr(ctx, 838, 288, 62, 100, 8); ctx.fill();
  ctx.strokeStyle = '#93a5c9'; ctx.lineWidth = 2;
  rr(ctx, 838, 288, 62, 100, 8); ctx.stroke();
  ctx.fillStyle = '#dfe9f7';
  ctx.font = 'bold 11px Georgia, serif';
  ctx.fillText('FUSE', 869, 310);
  if (state.fuseIn) {
    ctx.fillStyle = 'rgba(140,230,255,0.9)';
    rr(ctx, 856, 322, 26, 44, 12); ctx.fill();
    ctx.fillStyle = '#7ee787';
    ctx.beginPath(); ctx.arc(869, 378, 5, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.strokeStyle = 'rgba(223,233,247,0.5)';
    ctx.setLineDash([4, 4]);
    rr(ctx, 856, 322, 26, 44, 12); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#e4572e';
    ctx.beginPath(); ctx.arc(869, 378, 5, 0, Math.PI * 2); ctx.fill();
  }

  // Console body, radio face, keypad or screwed plate, locker below.
  ctx.fillStyle = grad(ctx, 0, 408, 0, 618, [[0, '#4c3a24'], [1, '#33250f']]);
  rr(ctx, 918, 408, 300, 210, 12); ctx.fill();
  ctx.strokeStyle = '#c9973f'; ctx.lineWidth = 2;
  rr(ctx, 918, 408, 300, 210, 12); ctx.stroke();
  ctx.fillStyle = '#16213c';
  rr(ctx, 936, 424, 264, 74, 8); ctx.fill();
  ctx.strokeStyle = '#4ea8a0'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 0; x <= 150; x += 6) {
    const y = 461 + Math.sin(x * 0.22 + t * 6) * (state.lockerOpen ? 14 : 5);
    if (x === 0) ctx.moveTo(950 + x, y); else ctx.lineTo(950 + x, y);
  }
  ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 21px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(state.lockerOpen ? '147.2' : '— — — . —', 1186, 470);
  ctx.font = 'italic 12px Georgia, serif';
  ctx.fillStyle = '#93a5c9';
  ctx.fillText('radio', 1186, 490);
  if (state.panelUnscrewed) {
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 3; c++) {
        const kx = 950 + c * 44;
        const ky = 512 + r * 24;
        ctx.fillStyle = '#26324e';
        rr(ctx, kx, ky, 36, 19, 5); ctx.fill();
        ctx.fillStyle = '#ffe9b8';
        ctx.font = 'bold 13px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('123456789C0#'[r * 3 + c], kx + 18, ky + 15);
      }
    }
    ctx.fillStyle = '#0d1830';
    rr(ctx, 1096, 512, 104, 34, 6); ctx.fill();
    ctx.fillStyle = '#ffb84d';
    ctx.font = 'bold 24px Georgia, serif';
    ctx.fillText(state.keypadEntry.padEnd(4, '·'), 1148, 538);
    ctx.font = 'italic 12px Georgia, serif';
    ctx.fillStyle = '#93a5c9';
    ctx.fillText('keypad', 1148, 566);
  } else {
    ctx.fillStyle = '#5d6b84';
    rr(ctx, 936, 508, 264, 96, 8); ctx.fill();
    ctx.fillStyle = '#39445c';
    for (const [sx, sy] of [[952, 524], [1184, 524], [952, 588], [1184, 588]]) {
      ctx.beginPath(); ctx.arc(sx, sy, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#dfe9f7'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sx - 5, sy); ctx.lineTo(sx + 5, sy); ctx.stroke();
    }
    ctx.fillStyle = '#e8eefc';
    ctx.font = 'italic 15px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('service panel — screwed shut', 1068, 562);
  }
  // Locker door strip at the console's foot, once the panel is off.
  if (state.panelUnscrewed) {
    ctx.fillStyle = state.lockerOpen ? '#241809' : '#54391e';
    rr(ctx, 1096, 576, 104, 30, 6); ctx.fill();
    ctx.strokeStyle = '#c9973f'; ctx.stroke();
  }
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 12px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(state.lockerOpen ? 'LOCK 2 · OPEN' : 'LOCK 2 · RADIO', 926, 642);
}

function drawHatch(ctx, state, t) {
  // Roof hatch, wheel and winch — lock number three, overhead.
  const hx = 548; const hy = 6; const hw = 204; const hh = 62;
  if (state.hatchOpen) {
    const shaft = grad(ctx, 0, 0, 0, 430, [[0, 'rgba(220,235,255,0.5)'], [1, 'rgba(220,235,255,0)']]);
    ctx.fillStyle = shaft;
    ctx.beginPath();
    ctx.moveTo(hx + 14, hy + hh); ctx.lineTo(hx + hw - 14, hy + hh);
    ctx.lineTo(hx + hw + 90, 440); ctx.lineTo(hx - 90, 440);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#0a1430';
    rr(ctx, hx, hy, hw, hh, 10); ctx.fill();
    ctx.fillStyle = '#f2f4e8';
    ctx.beginPath(); ctx.arc(hx + 150, hy + 26, 15, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#e9eefc';
    for (let i = 0; i < 14; i++) ctx.fillRect(hx + 16 + ((i * 53) % 170), hy + 8 + ((i * 29) % 44), 2, 2);
  } else {
    ctx.fillStyle = '#26324e';
    rr(ctx, hx, hy, hw, hh, 10); ctx.fill();
    ctx.strokeStyle = '#93a5c9'; ctx.lineWidth = 2.5;
    rr(ctx, hx, hy, hw, hh, 10); ctx.stroke();
  }
  // Wheel.
  const wx = 650; const wy = 100;
  ctx.strokeStyle = state.hatchOpen ? '#7ee787' : '#c9973f';
  ctx.lineWidth = 6;
  ctx.beginPath(); ctx.arc(wx, wy, 30, 0, Math.PI * 2); ctx.stroke();
  const spin = state.hatchOpen ? t * 0.6 : state.leverSeq.length * 0.5;
  for (let i = 0; i < 4; i++) {
    const a = spin + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(wx + Math.cos(a) * 30, wy + Math.sin(a) * 30);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5a24';
  ctx.beginPath(); ctx.arc(wx, wy, 8, 0, Math.PI * 2); ctx.fill();
  // Winch shaft and crank, if fitted.
  ctx.fillStyle = '#39445c';
  rr(ctx, 706, 88, 44, 26, 5); ctx.fill();
  if (state.crankOn) {
    ctx.strokeStyle = '#d9a441'; ctx.lineWidth = 6; ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(750, 101); ctx.lineTo(778, 101); ctx.lineTo(778, 130);
    ctx.stroke();
    ctx.fillStyle = '#7a2e2e';
    rr(ctx, 768, 128, 20, 12, 5); ctx.fill();
  }
  // Panel lamp: dark, amber, or green.
  ctx.fillStyle = state.hatchOpen ? '#7ee787' : state.fuseIn ? '#7ee787' : '#e4572e';
  ctx.beginPath(); ctx.arc(574, 100, 7, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(state.hatchOpen ? 'LOCK 3 · OPEN — OUT!' : 'LOCK 3 · ROOF HATCH', 650, 152);
}

export function drawRoom(ctx, state, t, hoverId) {
  drawOutside(ctx, state, t);
  drawCabinFrame(ctx, state, t);
  drawMapAndPoster(ctx);
  drawBench(ctx, state);
  drawConsole(ctx, state, t);
  drawHatch(ctx, state, t);
  if (hoverId) {
    const spot = HOTSPOTS.find((s) => s.id === hoverId);
    if (spot) {
      ctx.strokeStyle = 'rgba(255,217,138,0.9)';
      ctx.lineWidth = 3;
      ctx.setLineDash([10, 7]);
      rr(ctx, spot.x, spot.y, spot.w, spot.h, 14);
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  // Vignette to seat the lamplight.
  const v = ctx.createRadialGradient(640, 360, 320, 640, 360, 860);
  v.addColorStop(0, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(2,4,12,0.5)');
  ctx.fillStyle = v;
  ctx.fillRect(0, 0, W, H);
}
