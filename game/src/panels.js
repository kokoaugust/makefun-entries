// panels.js — close-ups. Clicking a hotspot in the room opens one of
// these cards over the cabin: the route map, the bench dials, the radio
// keypad, the hatch lever, the keeper's note. Each draw returns its
// clickable rectangles with action strings; main.js owns what they do.

import { W, H, drawSymbol } from './scene.js';
import { SYMBOLS, elapsedSeconds, starRating } from './puzzles.js';

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrap(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else {
      line = test;
    }
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

function card(ctx, title, subtitle) {
  ctx.fillStyle = 'rgba(4,7,18,0.62)';
  ctx.fillRect(0, 0, W, H);
  const x = 270; const y = 72; const w = 740; const h = 576;
  ctx.fillStyle = '#1a2748';
  rr(ctx, x, y, w, h, 20); ctx.fill();
  ctx.strokeStyle = '#c9973f'; ctx.lineWidth = 3;
  rr(ctx, x, y, w, h, 20); ctx.stroke();
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 32px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, W / 2, y + 54);
  if (subtitle) {
    ctx.fillStyle = '#b9c4de';
    ctx.font = 'italic 17px Georgia, serif';
    ctx.fillText(subtitle, W / 2, y + 84);
  }
  // Close button.
  ctx.fillStyle = '#7a2e2e';
  ctx.beginPath(); ctx.arc(x + w - 34, y + 34, 19, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = '#ffe9b8'; ctx.lineWidth = 3; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x + w - 41, y + 27); ctx.lineTo(x + w - 27, y + 41);
  ctx.moveTo(x + w - 27, y + 27); ctx.lineTo(x + w - 41, y + 41);
  ctx.stroke();
  return [{ x: x + w - 56, y: y + 12, w: 44, h: 44, label: 'Close panel', action: 'close' }];
}

function button(ctx, x, y, w, h, label, action, opts = {}) {
  ctx.fillStyle = opts.fill || '#2a3a63';
  rr(ctx, x, y, w, h, 12); ctx.fill();
  ctx.strokeStyle = opts.stroke || '#c9973f';
  ctx.lineWidth = 2.5;
  rr(ctx, x, y, w, h, 12); ctx.stroke();
  ctx.fillStyle = opts.color || '#ffe9b8';
  ctx.font = `bold ${opts.fontSize || 19}px Georgia, serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, x + w / 2, y + h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
  return { x, y, w, h, label, action };
}

function drawMapPanel(ctx) {
  const clicks = card(ctx, 'The Kestrel Line', 'three stops, in order — the keeper painted them himself');
  ctx.fillStyle = '#efe3c2';
  rr(ctx, 400, 190, 480, 380, 12); ctx.fill();
  ctx.strokeStyle = '#31456e'; ctx.lineWidth = 4;
  ctx.setLineDash([10, 8]);
  ctx.beginPath();
  ctx.moveTo(640, 262);
  ctx.bezierCurveTo(500, 330, 780, 390, 640, 486);
  ctx.stroke();
  ctx.setLineDash([]);
  const stops = [
    ['pine', 'Pine Hollow', 'the line begins in the trees', 640, 266],
    ['wave', 'Wave Bridge', 'over the river, halfway up', 640, 376],
    ['star', 'Star Summit', 'the top station, above the weather', 640, 486],
  ];
  for (const [sym, name, note, x, y] of stops) {
    ctx.fillStyle = '#fff8e2';
    ctx.beginPath(); ctx.arc(x, y, 34, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#b98a2e'; ctx.lineWidth = 3; ctx.stroke();
    drawSymbol(ctx, sym, x, y, 42, '#31456e');
    ctx.fillStyle = '#31456e';
    ctx.font = 'bold 23px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(name, x + 52, y - 2);
    ctx.font = 'italic 15px Georgia, serif';
    ctx.fillStyle = '#6b5a3a';
    ctx.fillText(note, x + 52, y + 22);
  }
  ctx.fillStyle = '#b9c4de';
  ctx.font = 'italic 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Somewhere in this cabin, three dials are listening for exactly this order.', W / 2, 612);
  return clicks;
}

function drawPosterPanel(ctx) {
  const clicks = card(ctx, 'Last Car Down', 'the timetable, much annotated');
  ctx.fillStyle = '#e8d9ae';
  rr(ctx, 420, 190, 440, 340, 12); ctx.fill();
  ctx.fillStyle = '#7a2e2e';
  ctx.font = 'bold 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('KESTREL LINE', W / 2, 252);
  ctx.fillStyle = '#31456e';
  ctx.font = '24px Georgia, serif';
  ctx.fillText('17:05 — Pine Hollow', W / 2, 312);
  ctx.fillText('18:40 — Wave Bridge', W / 2, 356);
  ctx.fillText('20:15 — Star Summit', W / 2, 400);
  ctx.font = 'bold 27px Georgia, serif';
  ctx.fillText('21:47 — car No. 4, last down', W / 2, 456);
  ctx.strokeStyle = '#c0392b'; ctx.lineWidth = 3.5;
  ctx.beginPath(); ctx.ellipse(W / 2, 448, 196, 27, -0.02, 0, Math.PI * 2); ctx.stroke();
  ctx.fillStyle = '#6b5a3a';
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('“mind the hatch, mind the flags” — in pencil, underlined twice', W / 2, 502);
  ctx.fillStyle = '#b9c4de';
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('Car No. 4. That is this cabin. The last car down is not going down.', W / 2, 612);
  return clicks;
}

function drawDialPanel(ctx, state) {
  const clicks = card(
    ctx,
    state.benchOpen ? 'Bench compartment — open' : 'Bench compartment',
    state.benchOpen ? 'lock 1 of 3, beaten by a route map' : 'three symbol dials. Click ▲ ▼ to turn them.',
  );
  ctx.fillStyle = '#33250f';
  rr(ctx, 370, 210, 540, 300, 16); ctx.fill();
  ctx.strokeStyle = '#c9973f'; ctx.lineWidth = 3;
  rr(ctx, 370, 210, 540, 300, 16); ctx.stroke();
  if (state.benchOpen) {
    ctx.fillStyle = '#efe3c2';
    ctx.font = 'italic 21px Georgia, serif';
    ctx.textAlign = 'center';
    wrap(ctx, 'Inside were a screwdriver and the keeper’s note. Both are in your inventory now — the note is worth reading.', W / 2, 330, 460, 30);
    clicks.push(button(ctx, 520, 430, 240, 54, 'Read the note', 'note'));
    return clicks;
  }
  state.dial.forEach((value, i) => {
    const cx = 470 + i * 170;
    clicks.push(button(ctx, cx - 34, 238, 68, 44, '▲', `dial:${i}:1`, { fontSize: 20 }));
    ctx.fillStyle = '#1c1410';
    ctx.beginPath(); ctx.arc(cx, 360, 62, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9973f'; ctx.lineWidth = 4; ctx.stroke();
    ctx.strokeStyle = 'rgba(255,217,138,0.35)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(cx, 360, 50, 0, Math.PI * 2); ctx.stroke();
    drawSymbol(ctx, SYMBOLS[value], cx, 360, 66, '#ffd98a');
    ctx.fillStyle = '#ffe9b8';
    ctx.font = 'bold 19px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(SYMBOLS[value].toUpperCase(), cx, 452);
    clicks.push(button(ctx, cx - 34, 466, 68, 44, '▼', `dial:${i}:-1`, { fontSize: 20 }));
  });
  ctx.fillStyle = '#b9c4de';
  ctx.font = 'italic 17px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('Pine, wave and star are on the map. Moon, bell and key are decoys.', W / 2, 580);
  ctx.fillText('The compartment opens the moment all three dials agree with the line.', W / 2, 608);
  return clicks;
}

function drawNotePanel(ctx) {
  const clicks = card(ctx, 'The keeper’s note', 'pencil, on the back of a ticket stub');
  ctx.save();
  ctx.translate(W / 2, 390);
  ctx.rotate(-0.025);
  ctx.fillStyle = '#f4ead0';
  rr(ctx, -280, -170, 560, 340, 8); ctx.fill();
  ctx.strokeStyle = '#c9b586'; ctx.lineWidth = 2;
  rr(ctx, -280, -170, 560, 340, 8); ctx.stroke();
  ctx.fillStyle = '#3a3226';
  ctx.font = 'italic 25px Georgia, serif';
  ctx.textAlign = 'center';
  const lines = [
    'If car 4 ever stops between towers —',
    'bench first, then the radio.',
    '',
    'The radio hums sweetest at',
  ];
  lines.forEach((line, i) => ctx.fillText(line, 0, -96 + i * 40));
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillStyle = '#7a2e2e';
  ctx.fillText('147.2', 0, 96);
  ctx.font = 'italic 21px Georgia, serif';
  ctx.fillStyle = '#3a3226';
  ctx.fillText('Locker keeps the crank and a spare fuse. — E.', 0, 146);
  ctx.restore();
  return clicks;
}

function drawKeypadPanel(ctx, state) {
  const clicks = card(
    ctx,
    state.lockerOpen ? 'Emergency locker — open' : 'Radio console',
    state.lockerOpen
      ? 'lock 2 of 3, beaten by a frequency'
      : state.panelUnscrewed
        ? 'a keypad behind the panel. Four digits.'
        : 'the service panel is screwed shut',
  );
  if (!state.panelUnscrewed) {
    ctx.fillStyle = '#5d6b84';
    rr(ctx, 430, 220, 420, 260, 14); ctx.fill();
    ctx.strokeStyle = '#39445c'; ctx.lineWidth = 3;
    rr(ctx, 430, 220, 420, 260, 14); ctx.stroke();
    for (const [sx, sy] of [[466, 256], [814, 256], [466, 444], [814, 444]]) {
      ctx.fillStyle = '#39445c';
      ctx.beginPath(); ctx.arc(sx, sy, 17, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#dfe9f7'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(sx - 10, sy); ctx.lineTo(sx + 10, sy); ctx.stroke();
    }
    ctx.fillStyle = '#e8eefc';
    ctx.font = 'italic 21px Georgia, serif';
    ctx.textAlign = 'center';
    wrap(ctx, 'Four screws, one plate, and something blinking faintly behind the seams.', W / 2, 336, 340, 30);
    if (state.hasScrewdriver) {
      clicks.push(button(ctx, 490, 516, 300, 56, 'Unscrew with screwdriver', 'unscrew'));
    } else {
      ctx.fillStyle = '#b9c4de';
      ctx.font = 'italic 18px Georgia, serif';
      ctx.fillText('You need a screwdriver. The bench compartment might keep one.', W / 2, 548);
    }
    return clicks;
  }
  if (state.lockerOpen) {
    ctx.fillStyle = '#33250f';
    rr(ctx, 420, 220, 440, 260, 14); ctx.fill();
    ctx.strokeStyle = '#c9973f'; ctx.lineWidth = 3;
    rr(ctx, 420, 220, 440, 260, 14); ctx.stroke();
    ctx.fillStyle = '#efe3c2';
    ctx.font = 'italic 21px Georgia, serif';
    ctx.textAlign = 'center';
    wrap(ctx, 'The crank handle and the glass fuse are in your inventory. The fuse box is beside the door; the winch waits under the hatch.', W / 2, 316, 380, 31);
    clicks.push(button(ctx, 500, 516, 280, 56, 'Back to the cabin', 'close'));
    return clicks;
  }
  // Display.
  ctx.fillStyle = '#0d1830';
  rr(ctx, 500, 196, 280, 76, 12); ctx.fill();
  ctx.strokeStyle = '#4ea8a0'; ctx.lineWidth = 2.5;
  rr(ctx, 500, 196, 280, 76, 12); ctx.stroke();
  ctx.fillStyle = '#ffb84d';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(state.keypadEntry.padEnd(4, '·').split('').join(' '), W / 2, 250);
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '#'];
  keys.forEach((key, i) => {
    const col = i % 3;
    const row = Math.floor(i / 3);
    const x = 508 + col * 92;
    const y = 296 + row * 76;
    clicks.push(button(ctx, x, y, 80, 64, key, `key:${key}`, {
      fontSize: 28,
      fill: key === 'C' ? '#5c2e2e' : '#26324e',
    }));
  });
  ctx.fillStyle = '#b9c4de';
  ctx.font = 'italic 17px Georgia, serif';
  ctx.fillText('A frequency is four digits if you drop the dot. C clears.', W / 2, 624);
  return clicks;
}

function drawHatchPanel(ctx, state, t) {
  const clicks = card(
    ctx,
    state.hatchOpen ? 'Roof hatch — open' : 'Roof hatch & winch',
    state.hatchOpen ? 'lock 3 of 3. Cold air, stars, freedom.' : 'power, crank, then four directions',
  );
  // Wheel.
  const wx = 500; const wy = 350;
  ctx.strokeStyle = state.hatchOpen ? '#7ee787' : '#c9973f';
  ctx.lineWidth = 11;
  ctx.beginPath(); ctx.arc(wx, wy, 92, 0, Math.PI * 2); ctx.stroke();
  const spin = state.hatchOpen ? t * 0.5 : state.leverSeq.length * 0.45;
  for (let i = 0; i < 4; i++) {
    const a = spin + (i * Math.PI) / 2;
    ctx.beginPath();
    ctx.moveTo(wx, wy);
    ctx.lineTo(wx + Math.cos(a) * 92, wy + Math.sin(a) * 92);
    ctx.stroke();
  }
  ctx.fillStyle = '#8a5a24';
  ctx.beginPath(); ctx.arc(wx, wy, 20, 0, Math.PI * 2); ctx.fill();
  // Status lines.
  ctx.textAlign = 'left';
  ctx.font = 'bold 20px Georgia, serif';
  const rows = [
    ['Fuse in the box', state.fuseIn],
    ['Crank on the winch', state.crankOn],
    ['Lever sequence', state.hatchOpen],
  ];
  rows.forEach(([label, done], i) => {
    const y = 250 + i * 44;
    ctx.fillStyle = done ? '#7ee787' : '#e4572e';
    ctx.beginPath(); ctx.arc(668, y - 7, 9, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ffe9b8';
    ctx.fillText(`${label}${i === 2 && !done ? ` — ${state.leverSeq.length} / 4` : ''}`, 690, y);
  });
  if (!state.fuseIn && state.hasFuse) {
    clicks.push(button(ctx, 664, 392, 268, 52, 'Fit the fuse (by the door)', 'fuse', { fontSize: 17 }));
  }
  if (!state.crankOn && state.hasCrank) {
    clicks.push(button(ctx, 664, 392 + (state.fuseIn ? 0 : 62), 268, 52, 'Fit the crank handle', 'crank', { fontSize: 17 }));
  }
  // Lever cross.
  const cx = 500; const cy = 548;
  const dirs = [
    ['up', '▲', cx, cy - 58],
    ['left', '◀', cx - 74, cy],
    ['down', '▼', cx, cy + 58],
    ['right', '▶', cx + 74, cy],
  ];
  ctx.fillStyle = '#b9c4de';
  ctx.font = 'italic 16px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('hatch lever — the tower flags know the order', 798, 516);
  for (const [dir, glyph, x, y] of dirs) {
    clicks.push(button(ctx, x - 30, y - 26, 60, 52, glyph, `lever:${dir}`, { fontSize: 22 }));
  }
  // Sequence dots.
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i < state.leverSeq.length || state.hatchOpen ? '#7ee787' : '#39445c';
    ctx.beginPath(); ctx.arc(726 + i * 48, 556, 13, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#c9973f'; ctx.lineWidth = 2; ctx.stroke();
  }
  return clicks;
}

function drawWinPanel(ctx, state) {
  const clicks = card(ctx, 'Out into the snow', 'the last cable car keeps its secrets; you keep the story');
  const stars = starRating(state);
  for (let i = 0; i < 3; i++) {
    drawSymbol(ctx, 'star', W / 2 + (i - 1) * 92, 268, 72, i < stars ? '#ffd98a' : '#39445c');
  }
  const secs = elapsedSeconds(state, state.finishedAt);
  const mm = Math.floor(secs / 60);
  const ss = String(secs % 60).padStart(2, '0');
  ctx.fillStyle = '#ffe9b8';
  ctx.font = 'bold 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`Escaped in ${mm}:${ss} · ${state.moves} moves · ${state.hintsUsed} hint${state.hintsUsed === 1 ? '' : 's'}`, W / 2, 372);
  ctx.fillStyle = '#b9c4de';
  ctx.font = 'italic 19px Georgia, serif';
  wrap(
    ctx,
    'Bench, radio, hatch — every lock answered to something the room had been showing you all along: a map, a note, and four flags in plain sight.',
    W / 2, 424, 600, 29,
  );
  clicks.push(button(ctx, 500, 520, 280, 58, 'Ride again (restart)', 'restart'));
  return clicks;
}

export function drawPanel(ctx, state, t) {
  switch (state.view) {
    case 'map': return drawMapPanel(ctx);
    case 'poster': return drawPosterPanel(ctx);
    case 'dial': return drawDialPanel(ctx, state);
    case 'note': return drawNotePanel(ctx);
    case 'keypad': return drawKeypadPanel(ctx, state);
    case 'hatch': return drawHatchPanel(ctx, state, t);
    case 'win': return drawWinPanel(ctx, state);
    default: return [];
  }
}
