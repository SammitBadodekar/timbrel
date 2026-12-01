import { chromium } from "playwright";
import { readFileSync } from "node:fs";
const out = process.argv[2], pub = process.argv[3], scratch = process.argv[4];
const svg = (n) => readFileSync(`${out}/${n}`, "utf8");
const b = await chromium.launch({ channel: "chrome" });
const shot = async (markup, w, h, path, scale = 1) => {
  const p = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: scale });
  await p.setContent(`<html><body style="margin:0;background:transparent">${markup}</body></html>`);
  await p.screenshot({ path, omitBackground: true }); await p.close();
};
const fit = (s, n) => svg(n).replace("<svg ", `<svg style="display:block" width="${s}" height="${s}" `);
await shot(fit(180, "app-icon-square.svg"), 180, 180, `${pub}/apple-touch-icon.png`);
await shot(fit(192, "app-icon.svg"), 192, 192, `${pub}/icon-192.png`);
await shot(fit(512, "app-icon.svg"), 512, 512, `${pub}/icon-512.png`);
await shot(fit(32, "mark-32.svg"), 32, 32, `${pub}/favicon-32.png`);
// proof sheet: dark + light, sizes, icons
const row = (bg, mono, ink) => [256, 64, 32, 24, 16].map((s) => {
  const k = s >= 48 ? "master" : s; let m = svg(`mark-${k}${mono ? "-mono" : ""}.svg`);
  if (ink) m = m.replaceAll('fill="#EDEAE3"', 'fill="#0B0B0A"');
  return m.replace("<svg ", `<svg width="${s}" height="${s}" `);
}).join("");
const html = `<div style="font-family:system-ui;background:#0B0B0A;padding:24px;display:flex;flex-direction:column;gap:20px">
<div style="display:flex;gap:24px;align-items:end">${row("#0B0B0A")}${row("#0B0B0A", true)}</div>
<div style="display:flex;gap:24px;align-items:end;background:#F1F3F4;padding:12px;border-radius:12px">${row("#F1F3F4", false, true)}</div>
<div style="display:flex;gap:24px;align-items:center">${fit(160, "app-icon.svg")}${fit(60, "app-icon.svg")}${fit(60, "app-icon-light.svg")}<img src="data:image/svg+xml;base64,${Buffer.from(readFileSync(pub + "/favicon.svg")).toString("base64")}" width="16" height="16"></div></div>`;
await shot(html, 1100, 560, `${scratch}/logo-proof.png`, 2);
await b.close(); console.log("done");
