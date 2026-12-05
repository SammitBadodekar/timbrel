import { test, expect, type Page } from "@playwright/test";
import { readFile, mkdir } from "node:fs/promises";
import { join } from "node:path";
const screenshots = join(process.cwd(), "e2e/screenshots");
async function screenshot(page: Page, name: string) {
  await page.waitForFunction(
    () =>
      !document
        .getAnimations()
        .some(
          (a) =>
            a.playState === "running" &&
            a.effect instanceof KeyframeEffect &&
            a.effect.target instanceof Element &&
            a.effect.target.matches(
              ".page,.studio-view,[data-slot=dialog-content],.t-reel-strip,.waveform-reveal",
            ),
        ),
  );
  await page.screenshot({ path: join(screenshots, name), fullPage: true });
}
test("Guitarist upload, audio practice, persistence, exports and plan upgrade", async ({
  page,
}) => {
  await mkdir(screenshots, { recursive: true });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/");
  await expect(page).toHaveURL(/\/login$/);
  await screenshot(page, "01-login.png");
  await page.getByRole("button", { name: "Continue with Google" }).click();
  await expect(
    page.getByRole("heading", { name: "Library", exact: true }),
  ).toBeVisible();
  // Free plan: the first song is on us.
  await expect(page.locator(".tb-plan .tb-plan-full")).toContainText(
    "0 of 1 song used",
  );
  await screenshot(page, "02-library.png");
  await page
    .getByLabel("Upload audio file")
    .setInputFiles("e2e/fixtures/Guitar practice.wav");
  // Stem picker (board 03): one tray, presets + summary, cost in the footer.
  await page.getByRole("button", { name: /^Band\b/ }).click();
  await page.getByRole("button", { name: /^Guitarist\b/ }).click();
  await expect(
    page.getByRole("button", { name: /^Guitarist\b/ }),
  ).toHaveAttribute("aria-pressed", "true");
  await screenshot(page, "03-stem-picker.png");
  await expect(
    page.getByRole("button", { name: /^Separate 6 stems · 1 song/ }),
  ).toBeVisible();
  await expect(page.getByText("Other · included")).toBeVisible();
  await expect(
    page.getByRole("meter", { name: "Stems selected" }),
  ).toHaveAttribute("aria-valuenow", "6");
  await screenshot(page, "04-confirm-cost.png");
  await page.evaluate(() => {
    const samples: number[] = [];
    Object.assign(window, { studioProgressSamples: samples });
    new MutationObserver(() => {
      const bar = document.querySelector("[role=progressbar]");
      if (bar) {
        const value = Number(bar.getAttribute("aria-valuenow"));
        if (samples.at(-1) !== value) samples.push(value);
      }
    }).observe(document.body, {
      subtree: true,
      attributes: true,
      childList: true,
    });
  });
  await page.getByRole("button", { name: /^Separate 6 stems · 1 song/ }).click();
  await expect(page.locator(".job-progress")).toBeVisible();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  // An accepted split opens the mixer right away; follow progress from the Library.
  await expect(page).toHaveURL(/\/songs\//);
  await page.getByRole("link", { name: "Back to library" }).first().click();
  await page.screenshot({ path: join(screenshots, "05-upload-progress.png") });
  const title = page.getByRole("link", {
    name: "Guitar practice",
    exact: true,
  });
  await expect(title).toHaveAttribute("href", /\/songs\//, { timeout: 15_000 });
  await expect(page.locator(".job-progress")).toHaveCount(0, {
    timeout: 15_000,
  });
  await expect(page.locator(".tb-plan .tb-plan-full")).toContainText(
    "1 of 1 song used",
  );
  const samples = await page.evaluate(
    () =>
      (window as unknown as { studioProgressSamples: number[] })
        .studioProgressSamples,
  );
  expect(samples.length).toBeGreaterThan(2);
  expect(samples.every((n, i) => i === 0 || n >= samples[i - 1]!)).toBe(true);
  await title.click();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeEnabled();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  const before = await page
    .locator("[data-playhead]")
    .first()
    .getAttribute("data-time");
  await expect
    .poll(async () =>
      Number(
        await page.locator("[data-playhead]").first().getAttribute("data-time"),
      ),
    )
    .toBeGreaterThan(Number(before) + 0.4);
  await page.getByRole("button", { name: "Pause", exact: true }).click();
  await page
    .getByRole("button", { name: "Solo Acoustic guitar", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Solo Acoustic guitar", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page
    .getByRole("button", { name: "Up a semitone", exact: true })
    .click();
  await page
    .getByRole("button", { name: "Up a semitone", exact: true })
    .click();
  await page
    .getByRole("slider", { name: "Acoustic guitar pan", exact: true })
    .focus();
  await page.keyboard.press("End");
  await expect(
    page.getByRole("slider", { name: "Acoustic guitar pan", exact: true }),
  ).toHaveValue("1");
  const tempoBefore = await page.getByTestId("tempo").textContent();
  await page.getByRole("button", { name: "Slower", exact: true }).click();
  await expect(page.getByTestId("tempo")).not.toHaveText(tempoBefore ?? "");
  await page.getByRole("button", { name: "Faster", exact: true }).click();
  await expect(page.getByTestId("tempo")).toHaveText(tempoBefore ?? "");
  await expect(
    page
      .getByRole("slider", { name: "Seek in vocals waveform", exact: true })
      .locator(".mx-wave"),
  ).toHaveAttribute("data-dimmed", "true");
  await expect(page.getByTestId("pitch")).toHaveText("+2 st");
  await expect(page.getByTestId("key")).toContainText("D maj");
  await expect(page.locator("[data-chord]").first()).toHaveText("D");
  await expect(page.locator("[data-chord]").nth(1)).toHaveText("Bm");
  await page
    .getByRole("button", { name: "Loop section B", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Loop", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "More count-in bars" }).click();
  await page.getByRole("button", { name: "Play", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Cancel count-in" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel count-in" }).click();
  await page.getByRole("button", { name: "Fewer count-in bars" }).click();
  await page.getByRole("button", { name: "Metronome", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Metronome", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Metronome", exact: true }).click();
  await page.locator(".mx-title h1").click();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: "Pause", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("Space");
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
  await page.keyboard.press("m");
  await expect(
    page.getByRole("button", { name: "Metronome", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("m");
  await page.getByRole("button", { name: "Lyrics", exact: true }).click();
  await expect(page.getByText("Find the part that moves you")).toBeVisible();
  await page.getByRole("button", { name: "Lyrics", exact: true }).click();
  await expect(page.locator(".save-status")).toHaveAttribute("data-state", "saved");
  const songUrl = page.url();
  await page.reload();
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeEnabled();
  await expect(page.getByTestId("pitch")).toHaveText("+2 st");
  await expect(
    page.getByRole("button", { name: "Solo Acoustic guitar", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByRole("button", { name: "Loop", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.setViewportSize({ width: 1440, height: 1200 });
  await screenshot(page, "06-studio.png");
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole("button", { name: "Export stems", exact: true }).click();
  await screenshot(page, "07-export.png");
  const wavPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Export WAV", exact: true }).click();
  const wav = await wavPromise;
  expect(wav.suggestedFilename()).toMatch(/\.wav$/);
  const wavBytes = await readFile((await wav.path())!);
  expect(wavBytes.toString("ascii", 0, 4)).toBe("RIFF");
  expect(wavBytes.readUInt16LE(34)).toBe(24);
  expect(wavBytes.length).toBeGreaterThan(1_000_000);
  expect(wavBytes.subarray(44).some((n) => n !== 0)).toBe(true);
  let leftEnergy = 0,
    rightEnergy = 0;
  for (let offset = 44; offset + 6 <= wavBytes.length; offset += 6 * 101) {
    leftEnergy += Math.abs(wavBytes.readIntLE(offset, 3));
    rightEnergy += Math.abs(wavBytes.readIntLE(offset + 3, 3));
  }
  expect(rightEnergy).toBeGreaterThan(leftEnergy * 5);
  const zipPromise = page.waitForEvent("download");
  await page
    .getByRole("button", { name: "Download original stem pack" })
    .click();
  const zip = await zipPromise,
    zipBytes = await readFile((await zip.path())!);
  expect(zipBytes.toString("ascii", 0, 2)).toBe("PK");
  expect(zipBytes.toString("utf8")).toContain("Acoustic guitar.wav");
  await expect(
    page.getByRole("status").filter({ hasText: "Your export is ready." }),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Back to library" }).click();
  // Upgrade from the sidebar plan card (board 06), yearly preselected.
  await page
    .locator(".tb-plan .tb-plan-full")
    .getByRole("button", { name: "Upgrade" })
    .click();
  await expect(page.locator(".bw-dialog")).toBeVisible();
  await screenshot(page, "08-paywall.png");
  await page
    .locator(".bw-dialog .bw-cta")
    .filter({ hasText: "Continue with yearly · $24.99" })
    .click();
  await expect(page.locator(".bw-cta-done")).toContainText(
    "Yearly plan active",
    { timeout: 10_000 },
  );
  await expect(page.locator(".bw-dialog")).toHaveCount(0);
  await expect(page.locator(".tb-plan")).toBeFocused();
  await expect(page.locator(".tb-plan .tb-plan-full")).toContainText(
    "Yearly plan",
  );
  await screenshot(page, "09-plan-active.png");
  expect(errors).toEqual([]);
  await page.goto(songUrl);
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeEnabled();
  await page.setViewportSize({ width: 390, height: 844 });
  await screenshot(page, "10-mobile-studio.png");
  await expect(
    page.getByRole("button", { name: "Play", exact: true }),
  ).toBeVisible();
});
test("custom overlap replacement, validation and the paywall after the free song", async ({
  page,
}) => {
  await page.addInitScript(() => {
    localStorage.setItem("timbrel-mock-auth", "1");
    localStorage.setItem(
      "timbrel-mock-v1",
      JSON.stringify({
        plan: { tier: "free", period: null, status: null, startedAt: null, used: 0, freeSongUsed: true },
        songs: [],
        projects: {},
        started: {},
        checkout: null,
      }),
    );
  });
  await page.goto("/");
  await page.getByLabel("Upload audio file").setInputFiles({
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("No audio here"),
  });
  await expect(page.getByRole("alert")).toContainText("Choose an audio file");
  await page
    .getByLabel("Upload audio file")
    .setInputFiles("e2e/fixtures/Guitar practice.wav");
  await page.getByRole("button", { name: "Customize stems" }).click();
  await page.getByLabel("Search instruments").fill("guitar");
  // Overlaps never replace silently: the chip arms a real "Replace with" action.
  await page.getByRole("button", { name: "Guitar", exact: true }).click();
  await expect(
    page.getByText("Guitar overlaps with acoustic and electric guitar"),
  ).toBeVisible();
  await page.getByRole("button", { name: "Replace with guitar" }).click();
  await expect(
    page.getByRole("button", { name: "Acoustic guitar", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await expect(
    page.getByRole("button", { name: "Guitar", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  // Free song already used: Separate opens the paywall over the picker (board 06).
  await page.getByRole("button", { name: /^Separate \d+ stems · \d songs?/ }).click();
  await expect(page.locator(".bw-dialog")).toBeVisible();
  await expect(page.locator(".bw-dialog")).toContainText("You’ve used your free song");
  await screenshot(page, "11-paywall-after-free-song.png");
});
test("import a song from a Spotify link: validation, paste-anywhere, failure + retry, phone row", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.addInitScript(() => {
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    localStorage.setItem("timbrel-mock-auth", "1");
    localStorage.setItem(
      "timbrel-mock-v1",
      JSON.stringify({
        credits: 3,
        songs: [],
        projects: {},
        started: {},
        ledger: [],
      }),
    );
  });
  await page.goto("/");
  // Board 02: the Spotify field sits in the add band with Import inside.
  const form = page.locator(".lib-linkfield");
  const field = form.getByLabel("Spotify track link");
  const importButton = form.getByRole("button", { name: "Import" });
  await expect(importButton).toBeDisabled();
  // Only Spotify songs: other services and playlists get a clear message.
  await field.fill("https://www.youtube.com/watch?v=dQw4w9WgXcQ");
  await importButton.click();
  await expect(form.getByRole("alert")).toHaveText("Paste a Spotify song link.");
  await field.fill("https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M");
  await importButton.click();
  await expect(form.getByRole("alert")).toContainText(
    "That’s a playlist on Spotify. Paste a link to a single song.",
  );
  await field.fill("https://open.spotify.com/intl-de/track/4uLU6hMCjMI75M1A2tKUQC?si=abc");
  await importButton.click();
  await expect(field).toHaveValue("");
  const job = page.locator(".lib-import-job");
  await expect(job).toBeVisible();
  await expect(job).toContainText("Importing from Spotify…");
  await expect(job).toContainText("Night Drive");
  await page.screenshot({ path: join(screenshots, "12-link-importing.png") });
  // Lands as a normal "Not separated" song with a Choose stems toast.
  const toast = page.locator(".lib-toast");
  await expect(toast).toContainText("Night Drive is ready", { timeout: 10_000 });
  await expect(job).toHaveCount(0);
  const card = page.locator('.lib-card[data-kind="unseparated"]', {
    hasText: "Night Drive",
  });
  await expect(card).toContainText("Choose stems");
  // Imported songs carry the Spotify artwork as their cover.
  await expect(card.locator('img[data-cover="art"]')).toBeVisible();
  await toast.getByRole("button", { name: "Choose stems" }).click();
  await expect(
    page.getByRole("dialog").getByRole("button", { name: /^Separate/ }).last(),
  ).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Paste anywhere on the page. Ids starting with 0 fail once in mock mode.
  const paste = (text: string) =>
    page.evaluate((value) => {
      const data = new DataTransfer();
      data.setData("text/plain", value);
      document.body.dispatchEvent(
        new ClipboardEvent("paste", { clipboardData: data, bubbles: true }),
      );
    }, text);
  await paste("https://music.apple.com/us/album/x/1440857781?i=1440857782");
  await expect(page.locator(".lib-alert")).toHaveText("Paste a Spotify song link.");
  await paste("spotify:track:0VjIjW4GlUZAMYd2vXMi3b");
  await expect(page.locator(".lib-import-job")).toContainText("Importing from Spotify…");
  const failed = page.locator('.lib-card[data-kind="failed"]');
  await expect(failed).toContainText("Import is temporarily unavailable", {
    timeout: 10_000,
  });
  await expect(failed).toContainText("From Spotify");
  await expect(failed).not.toContainText(/yt-dlp|cookie/i);
  await page.screenshot({ path: join(screenshots, "13-link-failed.png") });
  await failed.getByRole("button", { name: /^Retry importing/ }).click();
  await expect(page.locator(".lib-import-job")).toBeVisible();
  await expect(
    page.locator('.lib-card[data-kind="unseparated"]', { hasText: "Low Tide" }),
  ).toContainText("Choose stems", { timeout: 10_000 });
  await expect(page.locator('.lib-card[data-kind="failed"]')).toHaveCount(0);

  // Phone: the "Add a song" row carries a 44 px+ Spotify link button.
  await page.setViewportSize({ width: 390, height: 844 });
  const phoneLink = page.getByRole("button", { name: "Paste a Spotify link" });
  await expect(phoneLink).toBeVisible();
  const box = (await phoneLink.boundingBox())!;
  expect(box.height).toBeGreaterThanOrEqual(44);
  expect(box.width).toBeGreaterThanOrEqual(44);
  await phoneLink.click();
  await expect(page.getByRole("dialog", { name: "Import from Spotify" })).toBeVisible();
  await screenshot(page, "14-link-phone-sheet.png");
  expect(errors).toEqual([]);
});
