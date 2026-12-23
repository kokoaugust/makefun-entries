// The coast, the circuit and the karts, drawn in one canvas frame.
// Everything is vector shapes at draw time: no images, no network, and the
// scenery is seeded so every screenshot of the same corner matches.

import { SAMPLES, TRACK_WIDTH, BOOST_PADS, SHORTCUT, START_LINE } from './track.js';

function seeded(seed) {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}

const TREES = (() => {
  const rand = seeded(4517);
  const out = [];
  for (let i = 0; i < 900 && out.length < 240; i++) {
    const x = -1350 + rand() * 3400, y = -1150 + rand() * 2600;
    const clear = SAMPLES.every((s) => Math.hypot(s.x - x, s.y - y) > TRACK_WIDTH / 2 + 46);
    if (clear) out.push({ x, y, r: 17 + rand() * 22, tone: rand() });
  }
  return out;
})();

const FLOWERS = (() => {
  const rand = seeded(9021);
  return Array.from({ length: 260 }, () => ({
    x: -1350 + rand() * 3400, y: -1150 + rand() * 2600,
    c: ['#ffd166', '#ef476f', '#ffffff', '#c77dff'][Math.floor(rand() * 4)],
  }));
})();

function ribbon(ctx, width, style) {
  ctx.beginPath();
  SAMPLES.forEach((s, i) => { if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y); });
  ctx.closePath();
  ctx.lineWidth = width;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = style;
  ctx.stroke();
}

function drawGround(ctx, cam) {
  const g = ctx.createLinearGradient(cam.x - 800, cam.y - 600, cam.x + 800, cam.y + 600);
  g.addColorStop(0, '#7fb069');
  g.addColorStop(0.55, '#679c55');
  g.addColorStop(1, '#558544');
  ctx.fillStyle = g;
  ctx.fillRect(cam.x - 900, cam.y - 700, 1800, 1400);
  // Mown stripes across the infield.
  ctx.save();
  ctx.globalAlpha = 0.08;
  ctx.fillStyle = '#ffffff';
  for (let i = -8; i < 8; i++) {
    if (i % 2 === 0) ctx.fillRect(cam.x + i * 170, cam.y - 700, 170, 1400);
  }
  ctx.restore();
  for (const f of FLOWERS) {
    if (Math.abs(f.x - cam.x) > 850 || Math.abs(f.y - cam.y) > 650) continue;
    ctx.fillStyle = f.c;
    ctx.beginPath(); ctx.arc(f.x, f.y, 3.2, 0, Math.PI * 2); ctx.fill();
  }
  // The sea the circuit is named for, along the east edge.
  const sea = ctx.createLinearGradient(1680, 0, 2200, 0);
  sea.addColorStop(0, '#f4e3b2');
  sea.addColorStop(0.18, '#8ecae6');
  sea.addColorStop(1, '#219ebc');
  ctx.fillStyle = sea;
  ctx.fillRect(1680, -1250, 800, 2900);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 4;
  for (let i = 0; i < 16; i++) {
    ctx.beginPath();
    ctx.arc(1860 + (i % 3) * 140, -1080 + i * 150, 46, Math.PI * 0.15, Math.PI * 0.85);
    ctx.stroke();
  }
}

function drawShortcut(ctx) {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(SHORTCUT.ax, SHORTCUT.ay);
  ctx.lineTo(SHORTCUT.bx, SHORTCUT.by);
  ctx.lineWidth = SHORTCUT.width + 14;
  ctx.strokeStyle = '#a98467';
  ctx.stroke();
  ctx.lineWidth = SHORTCUT.width;
  ctx.strokeStyle = '#c9a87c';
  ctx.stroke();
  ctx.setLineDash([16, 22]);
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(90,64,40,0.5)';
  ctx.stroke();
  ctx.restore();
}

function drawTrack(ctx, time) {
  drawShortcut(ctx);
  ribbon(ctx, TRACK_WIDTH + 34, '#e9e4d8');            // pale apron
  // Red-and-white kerbs, dashed along both edges.
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.beginPath();
    SAMPLES.forEach((s, i) => {
      const px = Math.cos(s.angle + Math.PI / 2) * side * (TRACK_WIDTH / 2 + 7);
      const py = Math.sin(s.angle + Math.PI / 2) * side * (TRACK_WIDTH / 2 + 7);
      if (i === 0) ctx.moveTo(s.x + px, s.y + py); else ctx.lineTo(s.x + px, s.y + py);
    });
    ctx.closePath();
    ctx.lineWidth = 15;
    ctx.setLineDash([34, 34]);
    ctx.strokeStyle = '#d90429';
    ctx.stroke();
    ctx.lineDashOffset = 34;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.restore();
  }
  ribbon(ctx, TRACK_WIDTH, '#3d405b');                 // asphalt
  ribbon(ctx, TRACK_WIDTH - 26, '#464a68');
  // Centre dashes the eye can follow at speed.
  ctx.save();
  ctx.beginPath();
  SAMPLES.forEach((s, i) => { if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y); });
  ctx.closePath();
  ctx.lineWidth = 5;
  ctx.setLineDash([30, 42]);
  ctx.strokeStyle = 'rgba(255,255,255,0.5)';
  ctx.stroke();
  ctx.restore();
  drawStartLine(ctx);
  drawBoostPads(ctx, time);
}

function drawStartLine(ctx) {
  const s = START_LINE;
  ctx.save();
  ctx.translate(s.x, s.y);
  ctx.rotate(s.angle);
  const cell = TRACK_WIDTH / 8;
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 8; c++) {
      ctx.fillStyle = (r + c) % 2 ? '#141414' : '#ffffff';
      ctx.fillRect(-cell * 0.75 + r * cell * 0.5, -TRACK_WIDTH / 2 + c * cell, cell * 0.5, cell);
    }
  }
  // Gantry over the line, banners and all.
  ctx.fillStyle = '#26324a';
  ctx.fillRect(-7, -TRACK_WIDTH / 2 - 46, 14, 34);
  ctx.fillRect(-7, TRACK_WIDTH / 2 + 12, 14, 34);
  ctx.fillStyle = '#f5b301';
  ctx.fillRect(16, -TRACK_WIDTH / 2 - 16, 24, TRACK_WIDTH + 32);
  ctx.fillStyle = '#26324a';
  ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.save();
  ctx.translate(28, 0);
  ctx.rotate(Math.PI / 2);
  ctx.fillText('SAFFRON CUP', 0, 7);
  ctx.restore();
  ctx.restore();
}

function drawBoostPads(ctx, time) {
  for (const pad of BOOST_PADS) {
    ctx.save();
    ctx.translate(pad.x, pad.y);
    ctx.rotate(pad.angle);
    const pulse = 0.75 + Math.sin(time * 6) * 0.25;
    ctx.fillStyle = `rgba(255,140,0,${0.28 * pulse})`;
    ctx.beginPath(); ctx.roundRect(-34, -52, 68, 104, 12); ctx.fill();
    ctx.fillStyle = '#ffb703';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const x = -22 + i * 20;
      ctx.moveTo(x, -34); ctx.lineTo(x + 16, 0); ctx.lineTo(x, 34);
      ctx.lineTo(x + 9, 0); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
}

function drawScenery(ctx, cam, time) {
  // Grandstand and tents by the start straight.
  ctx.save();
  ctx.translate(180, 1130);
  ctx.fillStyle = '#8d99ae';
  ctx.beginPath(); ctx.roundRect(-190, -44, 380, 88, 10); ctx.fill();
  const rand = seeded(77);
  for (let r = 0; r < 4; r++) {
    for (let i = 0; i < 42; i++) {
      ctx.fillStyle = ['#ef476f', '#ffd166', '#06d6a0', '#118ab2', '#ffffff'][Math.floor(rand() * 5)];
      ctx.beginPath();
      ctx.arc(-172 + i * 8.4 + rand() * 3, -30 + r * 19, 3.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.fillStyle = '#26324a';
  ctx.fillRect(-200, -58, 400, 14);
  ctx.restore();
  for (const [x, y, c] of [[-470, 1090, '#e5484d'], [-260, 1150, '#3e8ef7'], [760, 1150, '#46a758']]) {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(x - 52, y + 30); ctx.lineTo(x, y - 44); ctx.lineTo(x + 52, y + 30);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.moveTo(x - 18, y + 30); ctx.lineTo(x, y - 44); ctx.lineTo(x + 18, y + 30);
    ctx.closePath(); ctx.fill();
  }
  for (const t of TREES) {
    if (Math.abs(t.x - cam.x) > 880 || Math.abs(t.y - cam.y) > 680) continue;
    ctx.fillStyle = 'rgba(0,0,0,0.18)';
    ctx.beginPath(); ctx.ellipse(t.x + 7, t.y + 9, t.r, t.r * 0.72, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = t.tone > 0.6 ? '#1b4332' : t.tone > 0.3 ? '#2d6a4f' : '#40916c';
    ctx.beginPath(); ctx.arc(t.x, t.y, t.r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    ctx.beginPath(); ctx.arc(t.x - t.r * 0.34, t.y - t.r * 0.34, t.r * 0.42, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.14)';
    ctx.beginPath(); ctx.arc(t.x + t.r * 0.3, t.y + t.r * 0.34, t.r * 0.46, 0, Math.PI * 2); ctx.fill();
  }
  // Bunting flags fluttering over the start straight.
  for (let i = 0; i < 16; i++) {
    const x = -350 + i * 46, y = 730 + Math.sin(i * 0.7 + time * 2) * 5;
    ctx.fillStyle = ['#e5484d', '#f5b301', '#3e8ef7', '#46a758'][i % 4];
    ctx.beginPath();
    ctx.moveTo(x, y); ctx.lineTo(x + 20, y + 4); ctx.lineTo(x + 4, y + 24);
    ctx.closePath(); ctx.fill();
  }
}

export function drawKart(ctx, kart, time) {
  ctx.save();
  ctx.translate(kart.x, kart.y);
  // Boost flame first, under the kart.
  if (kart.boost > 0 && kart.speed > 60) {
    const flick = 26 + Math.sin(time * 42 + kart.id) * 9;
    const flame = ctx.createLinearGradient(-24, 0, -24 - flick - 34, 0);
    flame.addColorStop(0, '#fff3b0');
    flame.addColorStop(0.45, '#ff8500');
    flame.addColorStop(1, 'rgba(220,47,2,0)');
    ctx.save();
    ctx.rotate(kart.angle);
    ctx.fillStyle = flame;
    ctx.beginPath();
    ctx.moveTo(-22, -9); ctx.lineTo(-26 - flick - 30, 0); ctx.lineTo(-22, 9);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(4, 7, 27, 19, kart.angle, 0, Math.PI * 2); ctx.fill();
  ctx.rotate(kart.angle);
  // Wheels.
  ctx.fillStyle = '#16161a';
  for (const [wx, wy] of [[15, -17], [15, 17], [-16, -18], [-16, 18]]) {
    ctx.beginPath(); ctx.roundRect(wx - 8, wy - 5, 16, 10, 4); ctx.fill();
  }
  // Body: nose, side pods, seat, spoiler.
  ctx.fillStyle = kart.colour;
  ctx.beginPath();
  ctx.moveTo(30, 0); ctx.quadraticCurveTo(28, -13, 12, -14);
  ctx.lineTo(-16, -15); ctx.quadraticCurveTo(-26, -14, -26, -6);
  ctx.lineTo(-26, 6); ctx.quadraticCurveTo(-26, 14, -16, 15);
  ctx.lineTo(12, 14); ctx.quadraticCurveTo(28, 13, 30, 0);
  ctx.fill();
  ctx.fillStyle = kart.trim;
  ctx.beginPath(); ctx.roundRect(-4, -15, 17, 30, 5); ctx.fill();
  ctx.fillStyle = kart.colour;
  ctx.beginPath(); ctx.roundRect(-31, -19, 9, 38, 3); ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath(); ctx.roundRect(8, -11, 16, 6, 3); ctx.fill();
  // Driver: suit, helmet, visor.
  ctx.fillStyle = '#26324a';
  ctx.beginPath(); ctx.arc(-8, 0, 10, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.trim;
  ctx.beginPath(); ctx.arc(-6, 0, 8.6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = kart.colour;
  ctx.beginPath(); ctx.arc(-6, 0, 8.6, -1.15, 1.15); ctx.fill();
  ctx.fillStyle = '#141824';
  ctx.beginPath(); ctx.roundRect(0, -5.5, 5, 11, 2.5); ctx.fill();
  ctx.restore();

  if (kart.shield > 0) {
    ctx.save();
    ctx.strokeStyle = 'rgba(142,202,230,0.9)';
    ctx.lineWidth = 3.5;
    ctx.fillStyle = 'rgba(142,202,230,0.16)';
    ctx.beginPath(); ctx.arc(kart.x, kart.y, 40 + Math.sin(time * 5) * 2.5, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }
  if (kart.spin > 0) {
    ctx.fillStyle = '#ffd166';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const a = time * 7 + i * (Math.PI * 2 / 3);
      ctx.fillText('✦', kart.x + Math.cos(a) * 26, kart.y - 24 + Math.sin(a) * 7);
    }
  }
  // Name plate: rivals labelled, the player gets the arrow instead.
  ctx.save();
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  if (kart.human) {
    const bob = Math.sin(time * 5) * 3;
    ctx.fillStyle = '#f5b301';
    ctx.strokeStyle = '#26324a';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(kart.x - 11, kart.y - 52 + bob);
    ctx.lineTo(kart.x + 11, kart.y - 52 + bob);
    ctx.lineTo(kart.x, kart.y - 36 + bob);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  } else {
    const w = ctx.measureText(kart.name).width + 14;
    ctx.fillStyle = 'rgba(20,24,36,0.72)';
    ctx.beginPath(); ctx.roundRect(kart.x - w / 2, kart.y - 50, w, 18, 9); ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillText(kart.name, kart.x, kart.y - 37);
  }
  ctx.restore();
}

function drawItems(ctx, race, time) {
  for (const box of race.boxes) {
    if (box.taken > 0) continue;
    const bob = Math.sin(time * 3.4 + box.x * 0.01) * 4;
    ctx.save();
    ctx.translate(box.x, box.y + bob);
    ctx.rotate(Math.sin(time * 2.2 + box.y * 0.01) * 0.16);
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath(); ctx.ellipse(3, 20 - bob, 17, 6, 0, 0, Math.PI * 2); ctx.fill();
    const g = ctx.createLinearGradient(-16, -16, 16, 16);
    g.addColorStop(0, '#ffe66d');
    g.addColorStop(0.55, '#f5b301');
    g.addColorStop(1, '#fb8500');
    ctx.fillStyle = g;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect(-17, -17, 34, 34, 8); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#26324a';
    ctx.font = 'bold 23px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('?', 0, 8);
    ctx.restore();
  }
  for (const slick of race.slicks) {
    ctx.fillStyle = 'rgba(22,22,26,0.82)';
    ctx.beginPath(); ctx.ellipse(slick.x, slick.y, 27, 19, slick.x, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(142,202,230,0.35)';
    ctx.beginPath(); ctx.ellipse(slick.x - 7, slick.y - 5, 10, 5, -0.5, 0, Math.PI * 2); ctx.fill();
  }
  for (const p of race.pebbles) {
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.angle);
    ctx.fillStyle = '#e5484d';
    ctx.beginPath();
    ctx.moveTo(15, 0); ctx.quadraticCurveTo(2, -10, -12, -6);
    ctx.lineTo(-7, 0); ctx.lineTo(-12, 6); ctx.quadraticCurveTo(2, 10, 15, 0);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.arc(4, 0, 4.4, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

export function drawRace(ctx, race, cam, particles, time) {
  ctx.save();
  ctx.translate(ctx.canvas.width / 2 - cam.x, ctx.canvas.height / 2 - cam.y);
  drawGround(ctx, cam);
  drawTrack(ctx, time);
  drawScenery(ctx, cam, time);
  drawItems(ctx, race, time);
  for (const p of particles) {
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife) * 0.8;
    ctx.fillStyle = p.colour;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  const sorted = [...race.karts].sort((a, b) => a.y - b.y);
  for (const kart of sorted) drawKart(ctx, kart, time);
  ctx.restore();
}

export function drawMinimap(ctx, race, x, y, w, h) {
  const xs = SAMPLES.map((s) => s.x), ys = SAMPLES.map((s) => s.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs);
  const minY = Math.min(...ys), maxY = Math.max(...ys);
  const sx = (v) => x + ((v - minX) / (maxX - minX)) * w;
  const sy = (v) => y + ((v - minY) / (maxY - minY)) * h;
  ctx.save();
  ctx.fillStyle = 'rgba(20,24,36,0.66)';
  ctx.beginPath(); ctx.roundRect(x - 12, y - 12, w + 24, h + 24, 14); ctx.fill();
  ctx.beginPath();
  SAMPLES.forEach((s, i) => { if (i === 0) ctx.moveTo(sx(s.x), sy(s.y)); else ctx.lineTo(sx(s.x), sy(s.y)); });
  ctx.closePath();
  ctx.lineWidth = 9;
  ctx.lineJoin = 'round';
  ctx.strokeStyle = '#e9e4d8';
  ctx.stroke();
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#8d99ae';
  ctx.stroke();
  for (const kart of race.karts) {
    ctx.fillStyle = kart.colour;
    ctx.strokeStyle = kart.human ? '#ffffff' : 'rgba(0,0,0,0.4)';
    ctx.lineWidth = kart.human ? 2.6 : 1.2;
    ctx.beginPath();
    ctx.arc(sx(kart.x), sy(kart.y), kart.human ? 6 : 4.4, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}
