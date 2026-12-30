/** Settings → Manage plan, for a paid plan and for Pro given without a subscription. */
import { test, expect, type Page } from "@playwright/test";

const open = async (page: Page, period: "yearly" | null) => {
  await page.addInitScript((period) => {
    if (sessionStorage.getItem("mp-seeded")) return;
    sessionStorage.setItem("mp-seeded", "1");
    localStorage.setItem("timbrel-mock-auth", "1");
    localStorage.setItem(
      "timbrel-mock-v1",
      JSON.stringify({
        plan: { tier: "pro", period, status: "active", startedAt: "2026-01-01T09:00:00.000Z", used: 1, freeSongUsed: true },
        songs: [], projects: {}, started: {}, checkout: null,
      }),
    );
  }, period);
  await page.goto("/");
  await page.getByRole("button", { name: "Settings" }).click();
};

test("a paid plan opens the billing page", async ({ page }) => {
  await open(page, "yearly");
  await page.getByRole("menuitem", { name: "Manage plan" }).click();
  await page.waitForURL("**/billing/return?status=portal");
});

test("Pro without a subscription says so instead of offering a dead button", async ({ page }) => {
  await open(page, null);
  await expect(page.getByText("Pro is free on this account")).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Manage plan" })).toHaveCount(0);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
});
