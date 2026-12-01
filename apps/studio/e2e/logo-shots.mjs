// Crops of the brand mark in the shell: desktop sidebar, tablet rail, phone bar, sign-in.
import { chromium } from "@playwright/test";
const BASE = process.env.BASE || "http://localhost:5190", out = process.argv[2];
const b = await chromium.launch({ channel: "chrome" });
for (const [name, w, h] of [["desktop", 1440, 900], ["tablet", 820, 1180], ["phone", 390, 844]]) {
  const p = await (await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 2 })).newPage();
  await p.goto(BASE + "/"); await p.waitForTimeout(1000);
  await p.screenshot({ path: `${out}/logo-${name}-login.png`, clip: { x: 0, y: 0, width: Math.min(w, 520), height: 120 } });
  await p.getByRole("button", { name: "Continue with Google" }).click();
  await p.getByRole("heading", { name: "Library", exact: true }).waitFor(); await p.waitForTimeout(500);
  await p.screenshot({ path: `${out}/logo-${name}-shell.png`, clip: { x: 0, y: 0, width: Math.min(w, 420), height: 160 } });
}
await b.close();
