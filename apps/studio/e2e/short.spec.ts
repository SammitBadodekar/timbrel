import { test, expect } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
const screenshots = join(process.cwd(), "e2e/screenshots");

test("Export as Short renders an MP4 in the browser", async ({ page }) => {
  test.setTimeout(180_000);
  await mkdir(screenshots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page
    .getByLabel("Upload audio file")
    .setInputFiles("e2e/fixtures/Guitar practice.wav");
  await page.getByRole("button", { name: /^Band\b/ }).click();
  await page.getByRole("button", { name: /^Separate \d+ stems · 1 song/ }).click();
  await expect(page).toHaveURL(/\/songs\//);
  const button = page.getByRole("button", { name: "Export as Short" });
  await expect(button).toBeEnabled({ timeout: 30_000 });
  await button.click();
  const dialog = page.getByRole("dialog", { name: "Export as Short" });
  await expect(dialog).toBeVisible();
  await dialog.getByRole("button", { name: "15 s" }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(screenshots, "short-01-dialog.png") });
  await dialog.getByRole("button", { name: "Make video" }).click();
  await expect(dialog.locator("video")).toBeVisible({ timeout: 120_000 });
  await page.screenshot({ path: join(screenshots, "short-02-done.png") });
  const bytes = await page.evaluate(async () => {
    const src = document.querySelector<HTMLVideoElement>(".mx-short video")!.src;
    const buf = new Uint8Array(await (await fetch(src)).arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000)
      s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    return btoa(s);
  });
  await writeFile(join(screenshots, "short.mp4"), Buffer.from(bytes, "base64"));
  // "My mix" with everything playing is a valid plan too.
  await dialog.getByRole("button", { name: "My mix" }).click();
  await expect(dialog.getByRole("button", { name: "Make again" })).toBeEnabled();
  expect(errors).toEqual([]);
});

test("phones open Export as Short from the More menu", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await page
    .getByLabel("Upload audio file")
    .setInputFiles("e2e/fixtures/Guitar practice.wav");
  await page.getByRole("button", { name: /^Band\b/ }).click();
  await page.getByRole("button", { name: /^Separate \d+ stems · 1 song/ }).click();
  await expect(page).toHaveURL(/\/songs\//);
  await expect(page.getByRole("button", { name: "Play", exact: true })).toBeEnabled({
    timeout: 30_000,
  });
  await page.getByRole("button", { name: /more/i }).first().click();
  await page.getByRole("menuitem", { name: "Export as Short" }).click();
  const dialog = page.getByRole("dialog", { name: "Export as Short" });
  await expect(dialog.getByRole("button", { name: "Make video" })).toBeVisible();
  await page.waitForTimeout(600);
  await page.screenshot({ path: join(screenshots, "short-03-phone.png") });
});
