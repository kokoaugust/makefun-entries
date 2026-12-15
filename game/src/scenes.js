// Scene painters for The Lantern Keeper. Each painter draws one 600x450 SVG picture.
// The left picture is painted with an empty diff set; the right picture with the set of
// difference ids active, and each id visibly changes exactly one thing in the drawing.

const S = (inner, defs = "") => `<svg viewBox="0 0 600 450" role="img" aria-label="scene picture"><defs>${defs}</defs>${inner}</svg>`;
const grad = (id, stops) => `<linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1">${stops.map(s => `<stop offset="${s[0]}" stop-color="${s[1]}"/>`).join("")}</linearGradient>`;
const stars = (n, seed, ymax = 180) => {
  let r = seed, out = "";
  const rnd = () => { r = (r * 16807) % 2147483647; return r / 2147483647; };
  for (let i = 0; i < n; i++) out += `<circle cx="${(rnd() * 600).toFixed(0)}" cy="${(rnd() * ymax).toFixed(0)}" r="${(1 + rnd() * 1.6).toFixed(1)}" fill="#ffe9b0" opacity="${(0.5 + rnd() * 0.5).toFixed(2)}"/>`;
  return out;
};

export function workshop(d) {
  const has = id => d.has(id);
  return S(`
  <rect width="600" height="450" fill="url(#wall)"/>
  <rect y="330" width="600" height="120" fill="#5a3a20"/>
  ${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 100}" y="330" width="98" height="120" fill="none" stroke="#4a2e16" stroke-width="3"/>`).join("")}
  <rect x="36" y="36" width="150" height="170" rx="8" fill="#16222e" stroke="#7a5230" stroke-width="8"/>
  ${stars(14, 42)}
  <circle cx="140" cy="78" r="17" fill="#f4e3ac"/>
  ${has("moon") ? "" : `<circle cx="132" cy="72" r="14" fill="#16222e"/>`}
  <path d="M36 120 H186 M111 36 V206" stroke="#7a5230" stroke-width="6"/>
  <rect x="228" y="96" width="210" height="10" fill="#7a5230"/>
  ${[248, 288, 328, 368, 404].map((x, i) => `<g><rect x="${x}" y="${62 - (i % 2) * 8}" width="24" height="${34 + (i % 2) * 8}" rx="5" fill="${["#7fb069", "#e07a5f", "#f2cc8f", "#81b29a", "#e07a5f"][i]}" opacity=".9"/><rect x="${x + 4}" y="${56 - (i % 2) * 8}" width="16" height="8" rx="3" fill="#3d405b"/></g>`).join("")}
  ${has("jar") ? "" : `<g><rect x="428" y="66" width="20" height="30" rx="5" fill="#bc6c25"/><rect x="432" y="60" width="12" height="8" rx="3" fill="#3d405b"/></g>`}
  ${[250, 330, 410, 490].map((x, i) => `<g><line x1="${x}" y1="0" x2="${x}" y2="${34 + i * 7}" stroke="#2b2118" stroke-width="3"/>
    <rect x="${x - 13}" y="${34 + i * 7}" width="26" height="34" rx="6" fill="#2b2118"/>
    <rect x="${x - 9}" y="${38 + i * 7}" width="18" height="26" rx="4" fill="${has("lamp") && i === 2 ? "#5a4632" : "#ffd166"}"/></g>`).join("")}
  <rect x="210" y="286" width="340" height="18" rx="4" fill="#8a5a2b"/>
  <rect x="226" y="304" width="16" height="60" fill="#6b4423"/><rect x="518" y="304" width="16" height="60" fill="#6b4423"/>
  <g><rect x="262" y="228" width="52" height="58" rx="8" fill="#2b2118"/><rect x="270" y="236" width="36" height="42" rx="6" fill="#ffd166"/>
  <circle cx="288" cy="257" r="9" fill="#fff3c4"/><path d="M262 228 q26 -20 52 0" fill="none" stroke="#2b2118" stroke-width="5"/></g>
  <path d="M350 286 l26 -34 8 6 -24 28z" fill="#9a9a9a"/><rect x="372" y="246" width="10" height="20" rx="4" transform="rotate(38 377 256)" fill="#b3541e"/>
  <g><rect x="420" y="258" width="30" height="28" rx="5" fill="${has("mug") ? "#2e6f6a" : "#b3541e"}"/><path d="M450 264 q16 6 0 16" fill="none" stroke="${has("mug") ? "#2e6f6a" : "#b3541e"}" stroke-width="5"/></g>
  ${has("book") ? "" : `<g><rect x="478" y="266" width="44" height="20" rx="3" fill="#3d405b"/><rect x="482" y="270" width="36" height="4" fill="#f2cc8f"/></g>`}
  <rect x="96" y="300" width="84" height="12" rx="5" fill="#8a5a2b"/><rect x="108" y="312" width="12" height="52" fill="#6b4423"/><rect x="156" y="312" width="12" height="52" fill="#6b4423"/>
  ${has("cat") ? "" : `<g><ellipse cx="138" cy="292" rx="26" ry="13" fill="#3d405b"/><circle cx="160" cy="284" r="10" fill="#3d405b"/>
    <path d="M152 276 l-3 -8 8 4zM166 276 l3 -8 -8 4z" fill="#3d405b"/><path d="M114 292 q-14 -4 -10 -16" fill="none" stroke="#3d405b" stroke-width="5"/></g>`}
  <ellipse cx="330" cy="398" rx="170" ry="26" fill="#7f5539"/><ellipse cx="330" cy="398" rx="130" ry="18" fill="#9c6644"/>
  <g><circle cx="528" cy="70" r="26" fill="#f6ead2" stroke="#7a5230" stroke-width="6"/>
  <path d="M528 70 L528 ${has("clock") ? "86" : "56"} M528 70 L${has("clock") ? "514" : "540"} 78" stroke="#2b2118" stroke-width="4" stroke-linecap="round"/></g>
  `, grad("wall", [[0, "#8a5a2b"], [1, "#6b4423"]]));
}

export function harbour(d) {
  const has = id => d.has(id);
  return S(`
  <rect width="600" height="450" fill="url(#sky)"/>
  ${stars(10, 7)}
  <circle cx="500" cy="70" r="30" fill="#f7b267"/>
  <rect y="270" width="600" height="180" fill="url(#sea)"/>
  ${[0, 1, 2, 3, 4, 5, 6, 7].map(i => `<path d="M${20 + i * 76} ${300 + (i % 3) * 26} q18 -8 36 0" fill="none" stroke="#a8dadc" stroke-width="3" opacity=".6"/>`).join("")}
  <g><path d="M70 270 L92 110 H128 L150 270z" fill="#f1faee"/>
  <path d="M82 210 L138 210 L144 244 L76 244z" fill="#e63946"/><path d="M88 150 L132 150 L136 178 L84 178z" fill="#e63946"/>
  <rect x="94" y="86" width="32" height="26" fill="#2b2118"/><rect x="99" y="91" width="22" height="16" fill="${has("beam") ? "#5a4632" : "#ffd166"}"/>
  <path d="M90 86 L110 68 L130 86z" fill="#2b2118"/>
  ${has("beam") ? "" : `<path d="M126 99 L300 70 L300 128z" fill="#ffd166" opacity=".28"/>`}
  <rect x="102" y="232" width="16" height="26" rx="7" fill="#2b2118"/></g>
  <path d="M30 290 q40 -34 90 -10 q50 -26 80 10 l0 20 H30z" fill="#4a4e69"/>
  <g><path d="M300 320 h150 l-24 34 h-102z" fill="#b3541e"/>
  <rect x="368" y="238" width="7" height="84" fill="#6b4423"/>
  <path d="M375 242 L${has("sail") ? "420" : "438"} 316 H375z" fill="#f6ead2"/>
  <path d="M368 250 L330 316 H368z" fill="#e07a5f"/>
  ${has("flag") ? "" : `<path d="M375 238 l26 7 -26 8z" fill="#e63946"/>`}
  <circle cx="340" cy="330" r="7" fill="#f6ead2"/><circle cx="375" cy="330" r="7" fill="#f6ead2"/><circle cx="410" cy="330" r="7" fill="#f6ead2"/></g>
  ${has("boat2") ? "" : `<g><path d="M486 352 h76 l-14 20 h-48z" fill="#2e6f6a"/><rect x="518" y="322" width="5" height="32" fill="#6b4423"/><path d="M523 324 L548 350 H523z" fill="#f2cc8f"/></g>`}
  ${[[200, 80], [248, 58], [300, 92]].map((p, i) => (has("gull") && i === 1) ? "" :
    `<path d="M${p[0] - 14} ${p[1]} q14 -12 28 0 q14 -12 28 0" fill="none" stroke="#f1faee" stroke-width="4" stroke-linecap="round"/>`).join("")}
  <rect x="0" y="392" width="240" height="14" fill="#6b4423"/>
  ${[20, 80, 140, 200].map(x => `<rect x="${x}" y="406" width="12" height="30" fill="#54351c"/>`).join("")}
  <rect x="36" y="356" width="38" height="36" fill="#9c6644" stroke="#6b4423" stroke-width="3"/>
  <rect x="80" y="362" width="32" height="30" fill="#7f5539" stroke="#6b4423" stroke-width="3"/>
  ${has("crate") ? "" : `<rect x="52" y="326" width="30" height="30" fill="#b08968" stroke="#6b4423" stroke-width="3"/>`}
  <g><rect x="196" y="318" width="7" height="74" fill="#2b2118"/><rect x="188" y="296" width="24" height="26" rx="5" fill="#2b2118"/><rect x="192" y="300" width="16" height="18" fill="#ffd166"/></g>
  `, grad("sky", [[0, "#1d3557"], [.7, "#457b9d"], [1, "#f7b267"]]) + grad("sea", [[0, "#2a6f97"], [1, "#123a52"]]));
}

export function garden(d) {
  const has = id => d.has(id);
  const flower = (x, y, c) => `<g><line x1="${x}" y1="${y + 26}" x2="${x}" y2="${y + 6}" stroke="#2d6a4f" stroke-width="4"/>
    ${[0, 72, 144, 216, 288].map(a => `<circle cx="${x + 9 * Math.cos(a * Math.PI / 180)}" cy="${y + 9 * Math.sin(a * Math.PI / 180)}" r="7" fill="${c}"/>`).join("")}
    <circle cx="${x}" cy="${y}" r="5" fill="#ffd166"/></g>`;
  return S(`
  <rect width="600" height="450" fill="url(#dawn)"/>
  <circle cx="92" cy="76" r="30" fill="#ffd166"/>
  ${has("cloud") ? "" : `<g fill="#fff8e7" opacity=".92"><ellipse cx="330" cy="66" rx="52" ry="18"/><ellipse cx="362" cy="56" rx="36" ry="15"/><ellipse cx="298" cy="56" rx="30" ry="13"/></g>`}
  <rect y="300" width="600" height="150" fill="#40916c"/>
  <path d="M0 300 q150 -26 300 0 q150 24 300 0 V450 H0z" fill="#52b788" opacity=".55"/>
  <g><rect x="356" y="196" width="170" height="120" fill="#f6ead2"/>
  <path d="M340 200 L441 128 L542 200z" fill="#b3541e"/>
  <rect x="424" y="250" width="36" height="66" rx="6" fill="#6b4423"/>
  <rect x="376" y="222" width="34" height="34" fill="#a8dadc" stroke="#6b4423" stroke-width="4"/>
  <rect x="472" y="222" width="34" height="34" fill="${has("window") ? "#2b2118" : "#ffd166"}" stroke="#6b4423" stroke-width="4"/>
  <rect x="486" y="140" width="22" height="44" fill="#9a9a9a"/>
  ${has("smoke") ? "" : `<g fill="#e9e4d8" opacity=".85"><circle cx="497" cy="126" r="9"/><circle cx="506" cy="108" r="12"/><circle cx="518" cy="88" r="15"/></g>`}</g>
  <g><rect x="120" y="238" width="18" height="80" fill="#6b4423"/>
  <circle cx="129" cy="196" r="58" fill="#2d6a4f"/><circle cx="92" cy="222" r="38" fill="#40916c"/><circle cx="166" cy="222" r="38" fill="#40916c"/>
  ${[[104, 182], [150, 168], [176, 206], [116, 224], [142, 232]].map((p, i) => (has("apple") && i === 2) ? "" : `<circle cx="${p[0]}" cy="${p[1]}" r="7" fill="#e63946"/>`).join("")}</g>
  ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map(i => `<rect x="${14 + i * 50}" y="312" width="10" height="40" fill="#e9d8a6"/>`).join("")}
  <rect x="8" y="324" width="584" height="8" fill="#d9c48a"/>
  ${flower(60, 382, "#e07a5f")}${flower(150, 398, "#f2cc8f")}${flower(250, 384, "#bc6c25")}
  ${has("flower") ? flower(340, 400, "#2e6f6a") : flower(340, 400, "#e07a5f")}
  ${flower(450, 390, "#f2cc8f")}${flower(540, 402, "#e07a5f")}
  ${has("butterfly") ? "" : `<g><ellipse cx="272" cy="150" rx="13" ry="9" fill="#7b5ea7" transform="rotate(-24 272 150)"/>
    <ellipse cx="296" cy="150" rx="13" ry="9" fill="#7b5ea7" transform="rotate(24 296 150)"/><rect x="281" y="142" width="6" height="18" rx="3" fill="#2b2118"/></g>`}
  <g><rect x="196" y="386" width="34" height="26" rx="5" fill="#2e6f6a"/><path d="M230 392 l22 -10 4 8 -22 10z" fill="#2e6f6a"/><path d="M196 392 q-14 4 -10 14" fill="none" stroke="#2e6f6a" stroke-width="5"/></g>
  `, grad("dawn", [[0, "#a8dadc"], [.6, "#f6ead2"], [1, "#f7b267"]]));
}

export function market(d) {
  const has = id => d.has(id);
  // a string of bulbs along a sagging wire from (20,y0) to (580,y0)
  const stringLights = (y0, sag, darkAt) => {
    let out = `<path d="M20 ${y0} Q300 ${y0 + sag * 2} 580 ${y0}" fill="none" stroke="#2b2118" stroke-width="3"/>`;
    for (let i = 0; i < 11; i++) {
      const t = i / 10, x = 20 + 560 * t;
      const yy = y0 + sag * (1 - (2 * t - 1) ** 2);
      const dark = darkAt === i;
      out += `<line x1="${x}" y1="${yy}" x2="${x}" y2="${yy + 8}" stroke="#2b2118" stroke-width="2"/><circle cx="${x}" cy="${yy + 15}" r="7" fill="${dark ? "#4a3a2a" : "#ffd166"}"/>`;
    }
    return out;
  };
  const bunting = () => {
    let out = `<path d="M150 150 Q300 190 450 150" fill="none" stroke="#2b2118" stroke-width="3"/>`;
    const cols = ["#e63946", "#f2cc8f", "#2e6f6a", "#e07a5f", "#7b5ea7", "#f2cc8f", "#e63946"];
    for (let i = 0; i < 7; i++) {
      const t = (i + 0.5) / 7, x = 150 + 300 * t, y = 150 + 40 * (1 - (2 * t - 1) ** 2);
      const c = has("bunting") && i === 3 ? "#2e6f6a" : cols[i];
      out += `<path d="M${x - 13} ${y} L${x + 13} ${y} L${x} ${y + 24}z" fill="${c}"/>`;
    }
    return out;
  };
  return S(`
  <rect width="600" height="450" fill="url(#night)"/>
  ${stars(26, 99, 200)}
  <circle cx="528" cy="56" r="22" fill="#f4e3ac"/><circle cx="519" cy="50" r="18" fill="#1d2440"/>
  ${has("star") ? "" : `<path d="M84 44 l5 14 15 1 -12 9 4 14 -12 -8 -12 8 4 -14 -12 -9 15 -1z" fill="#ffe9b0"/>`}
  ${stringLights(24, 34, has("bulb") ? 5 : -1)}
  ${stringLights(96, 26, -1)}
  <rect y="360" width="600" height="90" fill="#2e2a4a"/>
  ${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 100 + 8}" y="372" width="84" height="66" rx="6" fill="none" stroke="#45406e" stroke-width="3"/>`).join("")}
  ${bunting()}
  <!-- left stall -->
  <g>
    <rect x="52" y="240" width="12" height="130" fill="#6b4423"/><rect x="196" y="240" width="12" height="130" fill="#6b4423"/>
    ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${36 + i * 32} 196 L${68 + i * 32} 196 L${60 + i * 32} 242 L${44 + i * 32} 242z" fill="${i % 2 ? "#f6ead2" : "#e63946"}"/>`).join("")}
    <rect x="44" y="300" width="172" height="14" fill="#8a5a2b"/><rect x="52" y="314" width="156" height="52" fill="#7a4a22"/>
    ${[70, 104, 138, 172].map((x, i) => `<circle cx="${x}" cy="290" r="11" fill="${["#e07a5f", "#f2cc8f", "#7fb069", "#e63946"][i]}"/>`).join("")}
    <g><rect x="112" y="150" width="36" height="36" rx="6" fill="#2b2118"/>
    ${has("sign") ? `<path d="M130 158 l3.5 8 8.5.7 -6.4 5.6 2 8.3 -7.6 -4.6 -7.6 4.6 2 -8.3 -6.4 -5.6 8.5 -.7z" fill="#ffd166"/>`
      : `<circle cx="133" cy="168" r="10" fill="#ffd166"/><circle cx="129" cy="165" r="8" fill="#2b2118"/>`}
    <line x1="130" y1="150" x2="130" y2="140" stroke="#2b2118" stroke-width="3"/></g>
  </g>
  <!-- right stall -->
  <g>
    <rect x="396" y="240" width="12" height="130" fill="#6b4423"/><rect x="540" y="240" width="12" height="130" fill="#6b4423"/>
    ${[0, 1, 2, 3, 4, 5].map(i => `<path d="M${380 + i * 32} 196 L${412 + i * 32} 196 L${404 + i * 32} 242 L${388 + i * 32} 242z" fill="${i % 2 ? "#f6ead2" : "#2e6f6a"}"/>`).join("")}
    <rect x="388" y="300" width="172" height="14" fill="#8a5a2b"/><rect x="396" y="314" width="156" height="52" fill="#7a4a22"/>
    ${[412, 446, 480].map((x, i) => `<g><rect x="${x}" y="268" width="22" height="32" rx="5" fill="${["#7fb069", "#e07a5f", "#f2cc8f"][i]}"/><rect x="${x + 4}" y="262" width="14" height="7" rx="3" fill="#3d405b"/></g>`).join("")}
    ${has("jar") ? "" : `<g><rect x="514" y="268" width="22" height="32" rx="5" fill="#bc6c25"/><rect x="518" y="262" width="14" height="7" rx="3" fill="#3d405b"/></g>`}
    <g><circle cx="472" cy="338" r="10" fill="#f4e3ac"/><path d="M456 366 q16 -22 32 0z" fill="#7b5ea7"/></g>
  </g>
  <!-- crates + cat in the middle -->
  <rect x="252" y="322" width="44" height="40" fill="#9c6644" stroke="#6b4423" stroke-width="3"/>
  <rect x="300" y="330" width="38" height="32" fill="#7f5539" stroke="#6b4423" stroke-width="3"/>
  ${has("cat") ? "" : `<g><ellipse cx="274" cy="314" rx="22" ry="11" fill="#e9d8a6"/><circle cx="292" cy="307" r="9" fill="#e9d8a6"/>
    <path d="M285 300 l-3 -7 7 3zM298 300 l3 -7 -7 3z" fill="#e9d8a6"/><path d="M254 314 q-12 -3 -9 -14" fill="none" stroke="#e9d8a6" stroke-width="5"/></g>`}
  ${has("balloon") ? "" : `<g><path d="M352 300 q6 26 -4 44" fill="none" stroke="#f6ead2" stroke-width="2"/><ellipse cx="354" cy="282" rx="16" ry="20" fill="#e63946"/><path d="M350 300 l8 0 -4 7z" fill="#e63946"/></g>`}
  `, grad("night", [[0, "#141a33"], [.65, "#2b3560"], [1, "#4a3a5e"]]));
}

// diffs: x/y in percent of the 600x450 stage, r = hotspot radius percent
export const LEVELS = [
  { name: "The Workshop", paint: workshop, diffs: [
    { id: "moon", x: 22, y: 16, r: 6, label: "the moon is whole" },
    { id: "jar", x: 73, y: 18, r: 5, label: "a jar is missing from the shelf" },
    { id: "lamp", x: 68, y: 12, r: 6, label: "one hanging lantern is dark" },
    { id: "mug", x: 72, y: 60, r: 6, label: "the mug changed colour" },
    { id: "book", x: 83, y: 61, r: 6, label: "the book is gone" },
    { id: "cat", x: 23, y: 64, r: 7, label: "the cat left the stool" },
    { id: "clock", x: 88, y: 16, r: 6, label: "the clock shows a different time" } ] },
  { name: "Harbour Dawn", paint: harbour, diffs: [
    { id: "beam", x: 20, y: 22, r: 8, label: "the lighthouse beam is off" },
    { id: "sail", x: 67, y: 62, r: 8, label: "the big sail is smaller" },
    { id: "flag", x: 64, y: 53, r: 5, label: "the red flag is missing" },
    { id: "boat2", x: 87, y: 76, r: 7, label: "the little boat sailed away" },
    { id: "gull", x: 46, y: 13, r: 6, label: "one gull is missing" },
    { id: "crate", x: 11, y: 76, r: 6, label: "a crate is missing from the dock" } ] },
  { name: "The Keeper's Garden", paint: garden, diffs: [
    { id: "cloud", x: 55, y: 14, r: 8, label: "the cloud drifted away" },
    { id: "window", x: 81, y: 53, r: 6, label: "the cottage window went dark" },
    { id: "smoke", x: 84, y: 25, r: 7, label: "no smoke from the chimney" },
    { id: "apple", x: 29, y: 46, r: 5, label: "an apple is missing" },
    { id: "flower", x: 57, y: 89, r: 6, label: "one flower changed colour" },
    { id: "butterfly", x: 47, y: 33, r: 6, label: "the butterfly is gone" } ] },
  { name: "The Night Market", paint: market, diffs: [
    { id: "star", x: 14, y: 12, r: 6, label: "the bright star is gone" },
    { id: "bulb", x: 50, y: 16, r: 6, label: "one festival bulb is dark" },
    { id: "sign", x: 22, y: 37, r: 6, label: "the stall sign shows a star, not a moon" },
    { id: "bunting", x: 50, y: 41, r: 6, label: "one bunting flag changed colour" },
    { id: "jar", x: 87, y: 63, r: 6, label: "a jar is missing from the stall" },
    { id: "cat", x: 46, y: 69, r: 7, label: "the cat left the crates" },
    { id: "balloon", x: 59, y: 63, r: 6, label: "the red balloon floated away" } ] },
];
