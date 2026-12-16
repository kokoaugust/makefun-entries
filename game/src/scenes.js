// scenes.js — the four hand-drawn SVG scenes of Mina's Night Market.
// Each builder takes `v` (0 = left picture, 1 = right picture) and returns
// SVG markup for a 600x400 canvas. The right picture differs from the left
// only at the points listed in that scene's `diffs` array, so the click
// coordinates in `diffs` always match a real visual change.

// ---- tiny SVG shape helpers -------------------------------------------------
const rect = (x, y, w, h, fill, rx = 0, extra = '') =>
  `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" ${extra}/>`;
const circ = (cx, cy, r, fill, extra = '') =>
  `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" ${extra}/>`;
const ell = (cx, cy, rx, ry, fill, extra = '') =>
  `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="${fill}" ${extra}/>`;
const line = (x1, y1, x2, y2, stroke, w = 2, extra = '') =>
  `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" ${extra}/>`;
const poly = (points, fill, extra = '') => `<polygon points="${points}" fill="${fill}" ${extra}/>`;
const path = (d, fill, extra = '') => `<path d="${d}" fill="${fill}" ${extra}/>`;
const text = (x, y, str, size, fill, anchor = 'middle', weight = 'bold') =>
  `<text x="${x}" y="${y}" font-family="Verdana, sans-serif" font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}">${str}</text>`;
const group = (inner, extra = '') => `<g ${extra}>${inner}</g>`;

// A four-point sparkle star centred on (cx, cy).
function star(cx, cy, r, fill) {
  const s = r * 0.32;
  return poly(
    `${cx},${cy - r} ${cx + s},${cy - s} ${cx + r},${cy} ${cx + s},${cy + s} ${cx},${cy + r} ${cx - s},${cy + s} ${cx - r},${cy} ${cx - s},${cy - s}`,
    fill,
  );
}

// A row of small round bulbs sagging between two points (string lights).
function stringLights(x1, y1, x2, y2, sag, count, colors) {
  let out = path(`M ${x1} ${y1} Q ${(x1 + x2) / 2} ${(y1 + y2) / 2 + sag * 2} ${x2} ${y2}`, 'none', 'stroke="#2b2b3d" stroke-width="2" fill="none"');
  for (let i = 0; i < count; i++) {
    const t = count === 1 ? 0.5 : i / (count - 1);
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2 + sag * 2;
    const bx = (1 - t) * (1 - t) * x1 + 2 * (1 - t) * t * mx + t * t * x2;
    const by = (1 - t) * (1 - t) * y1 + 2 * (1 - t) * t * my + t * t * y2;
    out += line(bx, by, bx, by + 7, '#2b2b3d', 2);
    out += circ(bx, by + 13, 6, colors[i % colors.length]);
    out += circ(bx - 2, by + 11, 2, '#ffffff', 'opacity="0.7"');
  }
  return out;
}

// A sitting cat silhouette with ears, tail and eyes.
function cat(cx, cy, s, fur, scarf = null) {
  let out = '';
  out += path(`M ${cx + 16 * s} ${cy + 8 * s} q ${16 * s} ${-4 * s} ${12 * s} ${-18 * s}`, 'none', `stroke="${fur}" stroke-width="${5 * s}" fill="none" stroke-linecap="round"`);
  out += ell(cx, cy + 6 * s, 15 * s, 12 * s, fur);
  out += circ(cx, cy - 10 * s, 11 * s, fur);
  out += poly(`${cx - 10 * s},${cy - 16 * s} ${cx - 8 * s},${cy - 26 * s} ${cx - 2 * s},${cy - 18 * s}`, fur);
  out += poly(`${cx + 10 * s},${cy - 16 * s} ${cx + 8 * s},${cy - 26 * s} ${cx + 2 * s},${cy - 18 * s}`, fur);
  out += circ(cx - 4 * s, cy - 11 * s, 1.6 * s, '#20242e');
  out += circ(cx + 4 * s, cy - 11 * s, 1.6 * s, '#20242e');
  if (scarf) out += rect(cx - 9 * s, cy - 3 * s, 18 * s, 4.5 * s, scarf, 2 * s);
  return out;
}

// A round paper lantern with ribs and a tassel.
function lantern(cx, cy, r, color) {
  let out = line(cx, cy - r - 14, cx, cy - r, '#3a3a4d', 2);
  out += ell(cx, cy, r, r * 0.82, color);
  out += ell(cx, cy, r * 0.55, r * 0.82, 'none', 'stroke="#00000033" stroke-width="1.5" fill="none"');
  out += rect(cx - r * 0.35, cy - r * 0.92, r * 0.7, 4, '#8a6d3b', 2);
  out += line(cx, cy + r * 0.82, cx, cy + r * 0.82 + 10, '#d9a441', 2.5);
  out += circ(cx - r * 0.3, cy - r * 0.25, r * 0.16, '#ffffff', 'opacity="0.55"');
  return out;
}

// A striped market awning; `oddStripe` recolours one stripe in the right picture.
function awning(cx, topY, w, colorA, colorB, oddStripe = -1, oddColor = '#39b06b') {
  const h = 34, stripes = 7, sw = w / stripes;
  let out = '';
  for (let i = 0; i < stripes; i++) {
    const x = cx - w / 2 + i * sw;
    const fill = i === oddStripe ? oddColor : i % 2 === 0 ? colorA : colorB;
    out += poly(`${x + 6},${topY} ${x + sw + 6},${topY} ${x + sw},${topY + h} ${x},${topY + h}`, fill);
    out += circ(x + sw / 2, topY + h, sw / 2, fill);
  }
  return out;
}

// A wooden crate with slats.
function crate(x, y, w, h) {
  let out = rect(x, y, w, h, '#9a6b3f', 3);
  out += rect(x, y + h * 0.32, w, 3, '#7c5330');
  out += rect(x, y + h * 0.64, w, 3, '#7c5330');
  out += rect(x + 3, y + 3, w - 6, h - 6, 'none', 2, 'stroke="#7c5330" stroke-width="2" fill="none"');
  return out;
}

// A pile of round fruit on a counter.
function fruitPile(cx, cy, color, count) {
  const spots = [[-22, 0], [0, 2], [22, 0], [-11, -12], [11, -12], [0, -22]];
  let out = '';
  for (let i = 0; i < count; i++) {
    const [dx, dy] = spots[i];
    out += circ(cx + dx, cy + dy, 10, color);
    out += circ(cx + dx - 3, cy + dy - 3, 3, '#ffffff', 'opacity="0.5"');
    out += path(`M ${cx + dx} ${cy + dy - 9} q 4 -5 8 -4 q -2 5 -8 4`, '#3f9e4d');
  }
  return out;
}

// ---- Scene 1: Lantern Row (night market) ------------------------------------
function drawNightMarket(v) {
  let s = '';
  s += `<defs><linearGradient id="sky1" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#141c3d"/><stop offset="0.65" stop-color="#33255c"/><stop offset="1" stop-color="#57356b"/>
  </linearGradient></defs>`;
  s += rect(0, 0, 600, 400, 'url(#sky1)');
  // stars (one near the moon vanishes in the right picture)
  const stars = [[40, 36], [120, 22], [205, 48], [290, 26], [370, 44], [430, 24], [560, 110], [90, 80], [330, 78]];
  for (const [x, y] of stars) s += star(x, y, 5, '#ffe9a8');
  if (!v) s += star(468, 40, 7, '#fff3c4');
  // crescent moon
  s += circ(522, 55, 24, '#f7e7b0');
  s += circ(534, 47, 20, '#1d2650');
  // distant rooftops
  s += poly('0,210 60,180 120,210 190,175 260,210 340,182 420,210 500,178 600,210 600,240 0,240', '#241a45');
  // string lights across the top
  s += stringLights(-5, 92, 305, 70, 16, 9, ['#ffd166', '#ff8fa3', '#8ecae6']);
  s += stringLights(300, 70, 605, 96, 16, 9, ['#8ecae6', '#ffd166', '#95d5b2']);
  // balloon bunch at the left (gone in the right picture)
  if (!v) {
    s += path('M 62 150 q -6 22 2 38', 'none', 'stroke="#cfd8ff" stroke-width="1.6" fill="none"');
    s += ell(62, 118, 17, 21, '#ef476f');
    s += ell(56, 110, 5, 8, '#ffffff', 'opacity="0.5"');
    s += poly('58,140 66,140 62,148', '#c9184a');
  } else {
    s += path('M 62 150 q -6 22 2 38', 'none', 'stroke="#cfd8ff" stroke-width="1.6" fill="none" opacity="0.35"');
  }
  // ground
  s += rect(0, 322, 600, 78, '#2a2140');
  s += rect(0, 322, 600, 6, '#3d2f5c');
  for (let i = 0; i < 9; i++) s += ell(35 + i * 68, 352 + (i % 3) * 12, 22, 5, '#352a52');
  // three stalls
  const stalls = [
    { cx: 108, a: '#e63946', b: '#fff3e2', odd: v ? 2 : -1 },
    { cx: 300, a: '#4361ee', b: '#fff3e2', odd: -1 },
    { cx: 492, a: '#f4842b', b: '#fff3e2', odd: -1 },
  ];
  for (const st of stalls) {
    s += rect(st.cx - 62, 205, 8, 118, '#6b4a2f');
    s += rect(st.cx + 54, 205, 8, 118, '#6b4a2f');
    s += rect(st.cx - 72, 272, 144, 50, '#7c5330', 4);
    s += rect(st.cx - 72, 272, 144, 9, '#96683c', 4);
    s += awning(st.cx, 168, 158, st.a, st.b, st.odd);
  }
  // goods on the counters
  s += fruitPile(84, 262, '#e63946', 5);
  s += fruitPile(132, 262, '#ffd166', 4);
  s += fruitPile(276, 262, '#95d5b2', 5);
  s += fruitPile(468, 262, '#f4842b', 4);
  s += fruitPile(516, 262, '#ef476f', v ? 4 : 5);
  // jars on the middle stall
  for (let i = 0; i < 3; i++) {
    s += rect(306 + i * 22, 240, 16, 30, ['#8ecae6', '#ffd166', '#ff8fa3'][i], 4);
    s += rect(308 + i * 22, 234, 12, 7, '#5b4a68', 2);
  }
  // hanging lanterns (the middle one turns teal)
  s += lantern(108, 150, 15, '#ef476f');
  s += lantern(300, 150, 16, v ? '#2ec4b6' : '#e63946');
  s += lantern(492, 150, 15, '#ffd166');
  s += lantern(204, 132, 11, '#ff8fa3');
  s += lantern(398, 132, 11, '#95d5b2');
  // price tag on the middle stall (5 becomes 9)
  s += group(rect(-16, -12, 32, 24, '#fff8e6', 3) + text(0, 6, v ? '9' : '5', 17, '#c9184a'), 'transform="translate(330 278) rotate(-8)"');
  // stall signs
  s += rect(66, 222, 84, 22, '#3d2f5c', 4) + text(108, 238, 'FRUIT', 13, '#ffe9a8');
  s += rect(450, 222, 84, 22, '#3d2f5c', 4) + text(492, 238, 'SWEETS', 13, '#ffe9a8');
  // crates and the market cat
  s += crate(24, 326, 52, 34);
  s += crate(528, 326, 52, 34);
  s += cat(554, 312, 1.05, '#f2a65a');
  s += crate(196, 334, 44, 28);
  s += circ(218, 330, 9, '#e63946') + circ(206, 334, 8, '#ffd166');
  return s;
}

// ---- Scene 2: Tram Station at Dusk ------------------------------------------
function drawTramStation(v) {
  let s = '';
  s += `<defs><linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#3a4a7a"/><stop offset="0.55" stop-color="#b65c7a"/><stop offset="1" stop-color="#f2a65a"/>
  </linearGradient></defs>`;
  s += rect(0, 0, 600, 400, 'url(#sky2)');
  s += circ(88, 66, 26, '#ffd9a0');
  // skyline
  s += poly('0,190 0,120 55,120 55,150 110,150 110,105 170,105 170,190', '#4a3a63');
  s += poly('430,190 430,130 500,130 500,100 560,100 560,190 600,190 600,140 430,140', '#43335e');
  for (let i = 0; i < 8; i++) s += rect(18 + (i % 4) * 34, 128 + Math.floor(i / 4) * 26, 9, 12, '#ffd166', 1);
  for (let i = 0; i < 6; i++) s += rect(448 + (i % 3) * 40, 140 + Math.floor(i / 3) * 24, 9, 12, '#ffe9a8', 1);
  // platform
  s += rect(0, 300, 600, 100, '#5c4a6e');
  s += rect(0, 300, 600, 8, '#8a739e');
  for (let i = 0; i < 10; i++) s += rect(8 + i * 60, 318, 34, 5, '#e8dff5');
  // tram tracks
  s += rect(0, 288, 600, 12, '#3d2f4d');
  s += line(0, 292, 600, 292, '#c9c9d9', 2) + line(0, 297, 600, 297, '#c9c9d9', 2);
  // the tram
  s += rect(36, 158, 350, 118, '#2a9d8f', 16);
  s += rect(36, 158, 350, 26, '#21867a', 13);
  s += rect(36, 240, 350, 14, '#e9c46a');
  s += rect(52, 196, 52, 40, '#cfe8ef', 6);
  s += rect(116, 196, 52, 40, '#cfe8ef', 6);
  s += rect(180, 196, 52, 40, '#cfe8ef', 6);
  s += rect(244, 196, 52, 40, '#cfe8ef', 6);
  s += rect(308, 196, 62, 40, '#bfe0ea', 6);
  // passengers (the one in the third window vanishes)
  s += circ(78, 216, 9, '#264653') + path('M 66 236 q 12 -12 24 0 z', '#264653');
  s += circ(142, 218, 8, '#7f4f24') + path('M 131 236 q 11 -11 22 0 z', '#7f4f24');
  if (!v) s += circ(206, 216, 9, '#5a189a') + path('M 194 236 q 12 -12 24 0 z', '#5a189a');
  s += circ(270, 218, 8, '#9d0208') + path('M 259 236 q 11 -11 22 0 z', '#9d0208');
  s += circ(338, 214, 9, '#264653') + path('M 326 236 q 12 -13 24 0 z', '#264653');
  // tram wheels and pantograph
  s += circ(96, 282, 13, '#20242e') + circ(96, 282, 5, '#8d99ae');
  s += circ(330, 282, 13, '#20242e') + circ(330, 282, 5, '#8d99ae');
  s += line(170, 158, 211, 132, '#20242e', 3) + line(252, 158, 211, 132, '#20242e', 3) + line(196, 132, 226, 132, '#20242e', 3);
  s += line(0, 128, 600, 128, '#20242e', 2);
  // route sign on the tram
  s += rect(178, 164, 66, 18, '#fff8e6', 4) + text(211, 178, 'RING 7', 12, '#264653');
  // hanging platform sign (2 becomes 3)
  s += line(90, 96, 90, 112, '#20242e', 3);
  s += rect(70, 112, 40, 34, '#264653', 5) + text(90, 137, v ? '3' : '2', 24, '#ffffff');
  // station clock (hands move from 6:00 to 7:30)
  s += rect(472, 60, 10, 60, '#264653');
  s += circ(477, 92, 30, '#fff8e6') + circ(477, 92, 30, 'none', 'stroke="#264653" stroke-width="5" fill="none"');
  s += circ(477, 92, 3.5, '#264653');
  if (!v) {
    s += line(477, 92, 477, 70, '#264653', 3.5);
    s += line(477, 92, 477, 112, '#264653', 3.5);
  } else {
    s += line(477, 92, 492, 104, '#264653', 3.5);
    s += line(477, 92, 477, 114, '#264653', 3.5);
  }
  // signal light (green turns red)
  s += rect(408, 150, 8, 140, '#264653');
  s += rect(402, 158, 20, 44, '#20242e', 5);
  s += circ(412, 170, 6.5, v ? '#e63946' : '#5a2b33');
  s += circ(412, 190, 6.5, v ? '#1f3d2b' : '#2ec4b6');
  // bench with a traveller's bag (brown turns purple)
  s += rect(430, 296, 120, 9, '#8a5a33', 3);
  s += rect(430, 278, 120, 8, '#a06a3c', 3);
  s += rect(436, 305, 8, 26, '#5b4a3a') + rect(536, 305, 8, 26, '#5b4a3a');
  s += rect(448, 262, 30, 26, v ? '#7b2cbf' : '#8a5a33', 5);
  s += path('M 455 262 q 8 -10 16 0', 'none', 'stroke="#5b4a3a" stroke-width="3" fill="none"');
  s += rect(448, 272, 30, 5, '#5b4a3a');
  // poster board (sun becomes moon)
  s += rect(522, 196, 62, 78, '#fff8e6', 4) + rect(522, 196, 62, 78, 'none', 4, 'stroke="#264653" stroke-width="3" fill="none"');
  if (!v) {
    s += circ(553, 224, 13, '#f4842b');
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      s += line(553 + Math.cos(a) * 17, 224 + Math.sin(a) * 17, 553 + Math.cos(a) * 22, 224 + Math.sin(a) * 22, '#f4842b', 2.5);
    }
  } else {
    s += circ(553, 224, 13, '#4361ee') + circ(560, 218, 11, '#fff8e6');
    s += star(540, 214, 4, '#4361ee');
  }
  s += text(553, 258, 'JAZZ', 13, '#264653');
  // pigeons on the platform (one flies away)
  const pigeon = (x, y, flip) => group(
    ell(0, 0, 11, 7, '#8d99ae') + circ(9 * flip, -6, 5, '#6c7a8d') +
    poly(`${13 * flip},-6 ${18 * flip},-4 ${13 * flip},-3`, '#f4842b') +
    path('M -9 1 q -8 -3 -12 -8 q 7 1 12 5 z', '#6c7a8d') +
    line(-3, 6, -3, 11, '#e76f51', 1.6) + line(3, 6, 3, 11, '#e76f51', 1.6),
    `transform="translate(${x} ${y})"`,
  );
  s += pigeon(262, 344, 1);
  if (!v) s += pigeon(302, 348, -1);
  s += pigeon(344, 342, 1);
  // lamp posts
  for (const lx of [40, 580]) {
    s += rect(lx - 3, 210, 6, 92, '#264653');
    s += circ(lx, 202, 9, '#ffe9a8') + circ(lx, 202, 15, '#ffe9a8', 'opacity="0.25"');
  }
  return s;
}

// ---- Scene 3: Rooftop Observatory -------------------------------------------
function drawObservatory(v) {
  let s = '';
  s += `<defs><linearGradient id="sky3" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#0b1026"/><stop offset="0.7" stop-color="#1d2a52"/><stop offset="1" stop-color="#2c3e70"/>
  </linearGradient></defs>`;
  s += rect(0, 0, 600, 400, 'url(#sky3)');
  // scattered stars
  const stars = [[30, 30], [80, 60], [150, 26], [220, 52], [300, 30], [360, 64], [560, 30], [520, 140], [40, 130], [250, 110], [330, 130]];
  for (const [x, y] of stars) s += star(x, y, 4.5, '#dbe7ff');
  // constellation (one star fades out)
  const cons = [[96, 118], [120, 90], [152, 104], [176, 76], [204, 96]];
  for (let i = 0; i < cons.length - 1; i++) {
    if (v && (i === 0 || i === 1)) continue; // lines touching the faded star go too
    s += line(cons[i][0], cons[i][1], cons[i + 1][0], cons[i + 1][1], '#7ea8ff', 1.4, 'opacity="0.55"');
  }
  cons.forEach(([x, y], i) => {
    if (v && i === 1) return;
    s += star(x, y, 6, '#ffe9a8');
  });
  // ringed planet (the ring vanishes)
  s += circ(470, 80, 30, '#e9c46a');
  s += path('M 442 68 q 28 -10 56 0 q -28 8 -56 0', '#d9a441', 'opacity="0.6"');
  s += path('M 444 92 q 26 8 52 0 q -26 -6 -52 0', '#d9a441', 'opacity="0.5"');
  if (!v) s += ell(470, 84, 52, 13, 'none', 'stroke="#f4e3b2" stroke-width="6" fill="none" transform="rotate(-14 470 84)"');
  s += circ(458, 68, 6, '#ffffff', 'opacity="0.45"');
  // crescent moon
  s += circ(70, 180, 16, '#f7e7b0') + circ(78, 174, 13, '#141d3f');
  // rooftop floor and parapet
  s += rect(0, 318, 600, 82, '#232c47');
  s += rect(0, 310, 600, 12, '#33406b');
  for (let i = 0; i < 8; i++) s += rect(14 + i * 76, 330, 52, 4, '#2c3757');
  // observatory dome (its window goes dark)
  s += rect(428, 240, 150, 78, '#46538a', 6);
  s += path('M 428 242 a 75 62 0 0 1 150 0 z', '#5a6cb0');
  s += rect(492, 182, 22, 40, '#2c3757', 4);
  s += rect(452, 262, 26, 30, v ? '#2c3757' : '#ffd166', 4);
  s += rect(528, 262, 26, 30, '#ffd166', 4);
  s += rect(496, 282, 16, 36, '#2c3757', 3);
  // telescope (its tube tips to a steeper angle)
  const tubeAngle = v ? -38 : -24;
  s += line(215, 268, 188, 320, '#8d99ae', 5);
  s += line(215, 268, 244, 320, '#8d99ae', 5);
  s += line(215, 268, 215, 322, '#8d99ae', 5);
  s += group(
    rect(-52, -10, 104, 20, '#e63946', 9) + rect(38, -13, 18, 26, '#c9184a', 5) +
    rect(-64, -6, 14, 12, '#264653', 4) + circ(52, 0, 7, '#8ecae6'),
    `transform="translate(215 248) rotate(${tubeAngle})"`,
  );
  s += circ(215, 262, 8, '#264653');
  // side table with books and a mug (top book and mug swap colours)
  s += rect(262, 306, 110, 8, '#7c5330', 3);
  s += rect(270, 314, 7, 26, '#5b4a3a') + rect(358, 314, 7, 26, '#5b4a3a');
  s += rect(272, 292, 46, 13, '#4361ee', 2);
  s += rect(276, 280, 40, 12, v ? '#f4842b' : '#2a9d8f', 2);
  s += rect(280, 269, 33, 11, '#e63946', 2);
  s += rect(336, 288, 20, 18, v ? '#4361ee' : '#e63946', 3);
  s += path('M 356 292 q 9 4 0 10', 'none', `stroke="${v ? '#4361ee' : '#e63946'}" stroke-width="3" fill="none"`);
  s += path('M 342 282 q 3 -6 0 -11 M 350 282 q 3 -6 0 -11', 'none', 'stroke="#cfd8ff" stroke-width="2" fill="none" opacity="0.8"');
  // star chart pinned to a board
  s += rect(96, 216, 74, 58, '#fff8e6', 4);
  s += circ(118, 238, 9, '#4361ee') + star(146, 230, 5, '#f4842b') + star(132, 256, 4, '#2a9d8f');
  s += line(118, 238, 146, 230, '#8d99ae', 1.2) + line(146, 230, 132, 256, '#8d99ae', 1.2);
  s += rect(96, 216, 74, 58, 'none', 4, 'stroke="#7c5330" stroke-width="3" fill="none"');
  // plant pots (one flower changes colour)
  const pot = (x, flower) =>
    poly(`${x - 14},318 ${x + 14},318 ${x + 10},340 ${x - 10},340`, '#c1666b') +
    path(`M ${x} 318 q -12 -14 -18 -12 M ${x} 318 q 0 -16 4 -22 M ${x} 318 q 12 -12 18 -10`, 'none', 'stroke="#3f9e4d" stroke-width="3" fill="none"') +
    circ(x - 18, 304, 6, flower) + circ(x + 4, 294, 6.5, flower) + circ(x + 18, 306, 6, flower) +
    circ(x - 18, 304, 2.2, '#fff3c4') + circ(x + 4, 294, 2.4, '#fff3c4') + circ(x + 18, 306, 2.2, '#fff3c4');
  s += pot(80, v ? '#ffd166' : '#ff8fa3');
  s += pot(398, '#b892ff');
  // string lights along the parapet
  s += stringLights(6, 300, 300, 292, 10, 8, ['#ffd166', '#ff8fa3', '#8ecae6']);
  // sleeping cat on a cushion
  s += ell(150, 336, 34, 10, '#7b2cbf');
  s += ell(150, 328, 22, 10, '#8d99ae');
  s += circ(168, 322, 9, '#8d99ae');
  s += poly('162,316 164,309 169,314', '#8d99ae') + poly('172,315 176,309 178,316', '#8d99ae');
  s += text(186, 306, 'z', 13, '#cfd8ff') + text(196, 294, 'z', 16, '#cfd8ff');
  // lantern on the floor
  s += lantern(540, 322, 12, '#ffd166');
  return s;
}

// ---- Scene 4: Bakery Street Morning -----------------------------------------
function drawBakeryStreet(v) {
  let s = '';
  s += `<defs><linearGradient id="sky4" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#aee3ff"/><stop offset="0.6" stop-color="#d8f3ff"/><stop offset="1" stop-color="#fff3d6"/>
  </linearGradient></defs>`;
  s += rect(0, 0, 600, 400, 'url(#sky4)');
  s += circ(540, 52, 24, '#ffd166') + circ(540, 52, 34, '#ffd166', 'opacity="0.3"');
  // clouds
  const cloud = (x, y, sc) => group(ell(0, 0, 30, 13, '#ffffff') + ell(-18, 4, 20, 10, '#ffffff') + ell(18, 4, 22, 11, '#ffffff'), `transform="translate(${x} ${y}) scale(${sc})"`);
  s += cloud(90, 48, 1) + cloud(300, 34, 0.8) + cloud(430, 66, 0.7);
  // neighbouring houses
  s += rect(0, 150, 92, 190, '#f4a261') + poly('-6,152 46,116 98,152', '#c1666b');
  s += rect(508, 160, 92, 180, '#8ecae6') + poly('502,162 554,126 606,162', '#5a6cb0');
  s += rect(22, 186, 22, 30, '#fff8e6', 3) + rect(52, 186, 22, 30, '#fff8e6', 3);
  s += rect(532, 196, 22, 30, '#fff8e6', 3) + rect(562, 196, 22, 30, '#fff8e6', 3);
  // the bakery building
  s += rect(150, 130, 300, 210, '#ffe5c4');
  s += poly('140,132 300,92 460,132', '#c9184a');
  s += rect(150, 130, 300, 12, '#e8b07d');
  // shop sign with a bird (the bird flies off)
  s += rect(216, 106, 168, 30, '#fff8e6', 6) + rect(216, 106, 168, 30, 'none', 6, 'stroke="#c9184a" stroke-width="3" fill="none"');
  s += text(300, 128, 'BAKERY', 19, '#c9184a');
  if (!v) {
    s += group(
      ell(0, 0, 9, 6, '#4361ee') + circ(8, -5, 4.5, '#4361ee') +
      poly('12,-5 17,-3 12,-2', '#f4842b') + path('M -7 1 q -7 -2 -10 -7 q 6 0 10 4 z', '#3555c9') +
      line(-2, 5, -2, 10, '#e76f51', 1.5) + line(3, 5, 3, 10, '#e76f51', 1.5),
      'transform="translate(300 96)"',
    );
  }
  // striped awning (one stripe turns green)
  s += awning(300, 146, 250, '#e63946', '#fff8e6', v ? 3 : -1);
  // big shop window with bread shelves (one croissant is eaten)
  s += rect(172, 196, 180, 96, '#bfe0ea', 6);
  s += rect(172, 196, 180, 96, 'none', 6, 'stroke="#8a5a33" stroke-width="5" fill="none"');
  s += line(262, 196, 262, 292, '#8a5a33', 4);
  s += rect(180, 238, 164, 6, '#8a5a33');
  s += rect(180, 272, 164, 6, '#8a5a33');
  const croissant = (x, y) => path(`M ${x - 13} ${y} q 13 -13 26 0 q -4 7 -13 7 q -9 0 -13 -7`, '#e8a34c') + line(x - 5, y - 6, x - 4, y + 2, '#c97e2c', 2) + line(x + 4, y - 6, x + 3, y + 2, '#c97e2c', 2);
  const loaf = (x, y) => ell(x, y, 13, 8, '#d98e4a') + line(x - 6, y - 4, x - 2, y - 1, '#b56f30', 2) + line(x + 1, y - 5, x + 5, y - 2, '#b56f30', 2);
  const rollCount = v ? 4 : 5;
  for (let i = 0; i < rollCount; i++) s += croissant(196 + i * 28, 228);
  for (let i = 0; i < 4; i++) s += loaf(204 + i * 38, 264);
  s += circ(338, 222, 7, '#ef476f') + circ(338, 222, 2.6, '#fff3c4');
  s += circ(338, 258, 7, '#ffd166') + circ(338, 258, 2.6, '#fff3c4');
  // window cat with a scarf (scarf turns green)
  s += rect(356, 250, 62, 42, '#fff8e6', 4) + rect(356, 250, 62, 42, 'none', 4, 'stroke="#8a5a33" stroke-width="4" fill="none"');
  s += cat(387, 272, 1.15, '#5a4a68', v ? '#2a9d8f' : '#e63946');
  // door with a wreath (the bow turns gold)
  s += rect(448, 216, 56, 124, '#7c5330', 5);
  s += rect(456, 226, 40, 44, '#bfe0ea', 4);
  s += circ(494, 286, 4, '#ffd166');
  s += circ(476, 252, 13, 'none', 'stroke="#3f9e4d" stroke-width="6" fill="none"');
  s += circ(466, 244, 3, '#e63946') + circ(486, 246, 3, '#e63946') + circ(476, 264, 3, '#e63946');
  s += poly(`476,266 466,274 472,280 476,274 480,280 486,274`, v ? '#e9c46a' : '#e63946');
  // chalkboard menu (the price changes)
  s += rect(56, 214, 52, 66, '#264653', 4) + rect(56, 214, 52, 66, 'none', 4, 'stroke="#8a5a33" stroke-width="4" fill="none"');
  s += text(82, 234, 'MENU', 11, '#ffffff');
  s += line(66, 242, 98, 242, '#ffffff', 1.4, 'opacity="0.7"');
  s += text(82, 258, v ? '17' : '12', 16, '#ffd166');
  s += text(82, 272, 'coins', 8.5, '#ffffff');
  // bicycle (its bell disappears)
  s += circ(84, 322, 21, 'none', 'stroke="#264653" stroke-width="3.5" fill="none"');
  s += circ(152, 322, 21, 'none', 'stroke="#264653" stroke-width="3.5" fill="none"');
  s += line(84, 322, 114, 290, '#e63946', 4) + line(114, 290, 152, 322, '#e63946', 4) + line(114, 290, 120, 322, '#e63946', 4) + line(84, 322, 120, 322, '#e63946', 3.5);
  s += line(148, 292, 152, 322, '#264653', 3.5);
  s += path('M 140 288 q 10 -6 18 0', 'none', 'stroke="#264653" stroke-width="3.5" fill="none"');
  s += rect(104, 284, 18, 6, '#5b4a3a', 3);
  if (!v) s += path('M 106 292 a 7 7 0 0 1 14 0 z', '#ffd166') + circ(113, 284, 2.4, '#e9c46a');
  s += rect(128, 296, 26, 18, '#c99a5b', 3);
  s += circ(136, 294, 5, '#e63946') + circ(146, 294, 5, '#ffd166');
  // street and flower boxes (one flower turns white)
  s += rect(0, 340, 600, 60, '#cbb9a0');
  s += rect(0, 340, 600, 7, '#b39d7f');
  for (let i = 0; i < 7; i++) s += ell(50 + i * 82, 368 + (i % 2) * 10, 26, 5, '#bfae94');
  const flowerBox = (x, odd) => {
    let out = rect(x - 34, 306, 68, 16, '#8a5a33', 3);
    const cols = ['#ef476f', '#ffd166', '#ff8fa3', '#b892ff'];
    for (let i = 0; i < 4; i++) {
      const fx = x - 24 + i * 16;
      out += line(fx, 308, fx, 296, '#3f9e4d', 2.5);
      out += circ(fx, 292, 6, odd && i === 1 ? '#ffffff' : cols[i]);
      out += circ(fx, 292, 2.2, '#fff3c4');
    }
    return out;
  };
  s += flowerBox(196, v);
  s += flowerBox(332, false);
  // a second bird on the neighbour roof
  s += group(ell(0, 0, 8, 5.5, '#f4842b') + circ(7, -4, 4, '#f4842b') + poly('10,-4 15,-2 10,-1', '#264653'), 'transform="translate(554 120)"');
  return s;
}

// ---- scene catalogue ----------------------------------------------------------
// diffs: { id, x, y, r, label } — x/y in the 600x400 canvas, r = click radius.
export const SCENES = [
  {
    id: 'market',
    title: 'Scene 1 · Lantern Row',
    subtitle: 'The night market is lighting up. Something small has shifted…',
    draw: drawNightMarket,
    diffs: [
      { id: 'lantern', x: 300, y: 150, r: 30, label: 'the middle lantern changed colour' },
      { id: 'star', x: 468, y: 40, r: 27, label: 'a star near the moon went out' },
      { id: 'balloon', x: 62, y: 118, r: 31, label: 'a balloon floated away' },
      { id: 'price', x: 330, y: 278, r: 27, label: 'the price tag changed' },
      { id: 'awning', x: 95, y: 186, r: 30, label: 'an awning stripe changed colour' },
      { id: 'fruit', x: 516, y: 252, r: 29, label: 'a fruit went missing' },
    ],
  },
  {
    id: 'tram',
    title: 'Scene 2 · Tram Station at Dusk',
    subtitle: 'The last tram is boarding. Seven details are not as they were.',
    draw: drawTramStation,
    diffs: [
      { id: 'clock', x: 477, y: 92, r: 31, label: 'the station clock shows a new time' },
      { id: 'signal', x: 412, y: 180, r: 25, label: 'the signal light changed' },
      { id: 'pigeon', x: 302, y: 348, r: 27, label: 'a pigeon flew away' },
      { id: 'passenger', x: 206, y: 216, r: 29, label: 'a passenger left the tram' },
      { id: 'poster', x: 553, y: 224, r: 29, label: 'the poster art changed' },
      { id: 'bag', x: 463, y: 275, r: 27, label: 'the bench bag changed colour' },
      { id: 'sign', x: 90, y: 129, r: 27, label: 'the platform number changed' },
    ],
  },
  {
    id: 'observatory',
    title: 'Scene 3 · Rooftop Observatory',
    subtitle: 'Mina is charting the sky. The rooftop has been quietly rearranged.',
    draw: drawObservatory,
    diffs: [
      { id: 'telescope', x: 215, y: 240, r: 36, label: 'the telescope tilted' },
      { id: 'planet', x: 470, y: 82, r: 38, label: 'the planet lost its ring' },
      { id: 'constellation', x: 120, y: 90, r: 27, label: 'a constellation star faded' },
      { id: 'flower', x: 80, y: 302, r: 27, label: 'the pot flowers changed colour' },
      { id: 'mug', x: 346, y: 297, r: 25, label: 'the mug changed colour' },
      { id: 'book', x: 296, y: 286, r: 25, label: 'a book changed colour' },
      { id: 'domewindow', x: 465, y: 277, r: 27, label: 'a dome window went dark' },
    ],
  },
  {
    id: 'bakery',
    title: 'Scene 4 · Bakery Street Morning',
    subtitle: 'Fresh bread, busy street. Eight little things are different.',
    draw: drawBakeryStreet,
    diffs: [
      { id: 'croissant', x: 308, y: 228, r: 26, label: 'a croissant was eaten' },
      { id: 'bell', x: 113, y: 289, r: 22, label: 'the bicycle bell is gone' },
      { id: 'chalk', x: 82, y: 252, r: 24, label: 'the menu price changed' },
      { id: 'stripe', x: 300, y: 162, r: 30, label: 'an awning stripe changed colour' },
      { id: 'scarf', x: 387, y: 269, r: 27, label: "the cat's scarf changed colour" },
      { id: 'bird', x: 300, y: 96, r: 27, label: 'the sign bird flew away' },
      { id: 'flower', x: 188, y: 292, r: 25, label: 'a flower turned white' },
      { id: 'bow', x: 476, y: 272, r: 25, label: 'the wreath bow changed colour' },
    ],
  },
];
