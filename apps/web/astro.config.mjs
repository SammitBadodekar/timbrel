import { readFileSync, readdirSync } from "node:fs";
import { defineConfig } from "astro/config";
import react from "@astrojs/react";

/** The demo scenes' CSS (the stageshow kit, look.css and each scene's own). */
const SCENE_CSS = /\.(ss-|tb-stage|sp |pr |lk )/;

/**
 * The scenes load on demand and their CSS must ship as files beside them.
 * Astro drops a stylesheet no page links to without a word, which would leave
 * the demos unstyled, so fail the build if one goes missing.
 */
const sceneCssGuard = {
  name: "scene-css-guard",
  hooks: {
    "astro:build:done": ({ dir }) => {
      const assets = new URL("_astro/", dir);
      const css = readdirSync(assets)
        .filter((f) => f.endsWith(".css"))
        .map((f) => readFileSync(new URL(f, assets), "utf8"))
        .join("");
      for (const cls of [".ss-stage", ".tb-stage", ".sp-win", ".pr-win", ".lk-win"]) {
        if (!css.includes(cls)) throw new Error(`Demo scene CSS is missing from the build: ${cls}`);
      }
    },
  },
};

const settledDirective = {
  name: "client-settled",
  hooks: {
    "astro:config:setup": ({ addClientDirective }) =>
      addClientDirective({ name: "settled", entrypoint: "./src/lib/client-settled.ts" }),
  },
};

// https://astro.build/config
export default defineConfig({
  site: "https://timbrel.samz.in",
  integrations: [react(), settledDirective, sceneCssGuard],
  devToolbar: { enabled: false },
  vite: {
    // Keep -webkit-backdrop-filter for iOS/Safari 16-17; the minifier otherwise
    // collapses the prefixed + unprefixed pair into one and a browser loses the blur.
    build: {
      cssTarget: ["chrome111", "edge111", "firefox114", "safari16"],
      // A page's own CSS goes inside its HTML, so first paint needs one response
      // and no second round trip. Scene CSS stays external (see above); any
      // other asset keeps Vite's default 4 KB limit.
      assetsInlineLimit: (file, content) =>
        file.endsWith(".css") ? !SCENE_CSS.test(content.toString()) : undefined,
    },
    // pnpm keeps react-dom out of the root; pre-bundle it so islands hydrate in dev.
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "lucide-react"],
    },
  },
});
