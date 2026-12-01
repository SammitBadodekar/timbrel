// Builds the Timbrel mark (L7, council-approved 9.5) as exact SVG paths:
// circle ∩ half-planes, with true arcs. Run: node design/logo/build-logo.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const T = Math.tan((12 * Math.PI) / 180);
const f = (n) => +n.toFixed(3);

// Grids: S = viewBox size, r = radius, left/right = cut offsets at y = c,
// steps = per-band right offsets, bands = [y0, y1], round = spike fillet radius.
export const GRIDS = {
  master: { S: 100, r: 48, left: 45, right: 53.5, steps: [0, 2, 4], bands: [[2, 32.5], [38, 62], [67.5, 98]], round: 1.5 },
  32: { S: 32, r: 15, left: 14.4, right: 17.4, steps: [0, 0, 0], bands: [[1, 10], [12, 20], [22, 31]], round: 0 },
  24: { S: 24, r: 11, left: 10.8, right: 12.8, steps: [0, 0, 0], bands: [[1, 7], [9, 15], [17, 23]], round: 0 },
  16: { S: 16, r: 7, left: 7.2, right: 8.95, steps: [0, 0.125, 0.25], bands: [[1, 5], [6, 10], [11, 15]], round: 0 },
};

function shapes(g) {
  const c = g.S / 2, r = g.r;
  const hw = (y) => Math.sqrt(Math.max(0, r * r - (y - c) ** 2));
  const inside = (x, y) => (x - c) ** 2 + (y - c) ** 2 <= r * r + 1e-9;
  // line x = x0 + T (y - c); intersections with circle, sorted by y
  const hits = (x0) => {
    // (x0 + T u - c)^2 + u^2 = r^2, u = y - c
    const d = x0 - c, A = T * T + 1, B = 2 * d * T, C = d * d - r * r;
    const disc = Math.sqrt(B * B - 4 * A * C);
    return [(-B - disc) / (2 * A), (-B + disc) / (2 * A)].map((u) => [x0 + T * u, c + u]);
  };
  const ang = ([x, y]) => Math.atan2(y - c, x - c);
  // clockwise (screen) arc from p to q
  const arcCW = (p, q) => {
    let d = ang(q) - ang(p);
    while (d <= 0) d += 2 * Math.PI;
    return `A${r} ${r} 0 ${d > Math.PI ? 1 : 0} 1 ${f(q[0])} ${f(q[1])}`;
  };
  const onCircle = (p, delta) => {
    const a = ang(p) + delta / r;
    return [c + r * Math.cos(a), c + r * Math.sin(a)];
  };
  const along = (from, to, dist) => {
    const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
    return [from[0] + ((to[0] - from[0]) * dist) / l, from[1] + ((to[1] - from[1]) * dist) / l];
  };
  const P = (p) => `${f(p[0])} ${f(p[1])}`;
  const out = [];

  // Left half: circle ∩ x ≤ left + t. Clockwise: bottom spike → arc → top spike → line down.
  {
    const [top, bot] = hits(g.left);
    if (g.round) {
      const a = along(top, bot, g.round), b = onCircle(top, -g.round);
      out.push(`M${P(bot)}${arcCW(bot, b)}Q${P(top)} ${P(a)}Z`);
    } else out.push(`M${P(bot)}${arcCW(bot, top)}Z`);
  }

  // Bands: circle ∩ y∈[y0,y1] ∩ x ≥ right + t + step. Clockwise from top-left.
  g.bands.forEach(([y0, y1], i) => {
    const x0 = g.right + g.steps[i];
    const xAt = (y) => x0 + T * (y - c);
    const [hTop, hBot] = hits(x0);
    const tl = inside(xAt(y0), y0) ? [xAt(y0), y0] : hTop;
    const bl = inside(xAt(y1), y1) ? [xAt(y1), y1] : hBot;
    const topIsEdge = tl[1] === y0, botIsEdge = bl[1] === y1;
    const tr = [c + hw(y0), y0], br = [c + hw(y1), y1];
    const roundTop = g.round && i === 0 && !topIsEdge;
    const roundBot = g.round && i === g.bands.length - 1 && !botIsEdge;
    let d = "";
    let arcStart;
    if (roundTop) {
      const a = along(tl, bl, g.round), b = onCircle(tl, g.round);
      d += `M${P(a)}Q${P(tl)} ${P(b)}`;
      arcStart = b;
    } else {
      d += `M${P(tl)}`;
      if (topIsEdge && hw(y0) > 1e-6) d += `L${P(tr)}`;
      arcStart = topIsEdge ? tr : tl;
    }
    const arcEnd = botIsEdge ? br : bl;
    if (roundBot) {
      const b = onCircle(bl, -g.round), a = along(bl, tl, g.round);
      d += `${arcCW(arcStart, b)}Q${P(bl)} ${P(a)}`;
    } else {
      d += arcCW(arcStart, arcEnd);
      if (botIsEdge) d += `L${P(bl)}`;
    }
    out.push(d + "Z");
  });
  return out;
}

const PATHS = Object.fromEntries(Object.entries(GRIDS).map(([k, g]) => [k, { S: g.S, d: shapes(g) }]));

// Preview sheet + TS module
const OFF = "#EDEAE3", INK = "#0B0B0A", COLS = ["#FF5A36", "#2F6BFF", "#7B4DFF"];
const svgMark = (k, { mono = false, ink = false } = {}) => {
  const { S, d } = PATHS[k];
  const body = d.map((p, i) => `<path d="${p}" fill="${i === 0 || mono ? (ink ? INK : OFF) : COLS[i - 1]}"/>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}">${body}</svg>`;
};
mkdirSync(join(here, "out"), { recursive: true });
for (const k of Object.keys(PATHS)) {
  writeFileSync(join(here, "out", `mark-${k}.svg`), svgMark(k));
  writeFileSync(join(here, "out", `mark-${k}-mono.svg`), svgMark(k, { mono: true }));
}
writeFileSync(join(here, "out", "paths.json"), JSON.stringify(PATHS, null, 1));
console.log(JSON.stringify(PATHS, null, 1));

// ---- App assets ----------------------------------------------------------
const pub = join(here, "../../apps/studio/public");
const p32 = PATHS[32].d;
writeFileSync(join(pub, "favicon.svg"),
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32"><style>.m{fill:#0B0B0A}@media (prefers-color-scheme:dark){.m{fill:#EDEAE3}}</style>` +
  `<path class="m" d="${p32[0]}"/>` + p32.slice(1).map((d, i) => `<path d="${d}" fill="${COLS[i]}"/>`).join("") + `</svg>\n`);
// App-icon tile: visible disc = 62% of the tile, centred at (51%, 50%).
const tile = (light = false, radius = true) => {
  const { d } = PATHS.master, s = 0.62 / 0.96, tx = 51 - 50 * s, ty = 50 - 50 * s;
  const bg = light ? OFF : INK, mix = light ? INK : OFF;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">` +
    `<rect width="100" height="100"${radius ? ' rx="22"' : ""} fill="${bg}"/>` +
    `<g transform="translate(${f(tx)} ${f(ty)}) scale(${f(s)})">` +
    d.map((p, i) => `<path d="${p}" fill="${i === 0 ? mix : COLS[i - 1]}"/>`).join("") + `</g></svg>\n`;
};
writeFileSync(join(here, "out", "app-icon.svg"), tile());
writeFileSync(join(here, "out", "app-icon-light.svg"), tile(true));
writeFileSync(join(here, "out", "app-icon-square.svg"), tile(false, false)); // iOS masks its own corners
