import { defineConfig } from "@playwright/test";
import base from "../playwright.config";
/** Same as playwright.config.ts but uses system Chrome (no browser download). */
export default defineConfig({
  ...base,
  testDir: ".",
  use: { ...base.use, channel: "chrome", browserName: undefined },
});
