import { defineConfig } from "astro/config";
import react from "@astrojs/react";

// https://astro.build/config
export default defineConfig({
  site: "https://timbrel.samz.in",
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    // Keep -webkit-backdrop-filter for iOS/Safari 16-17; the minifier otherwise
    // collapses the prefixed + unprefixed pair into one and a browser loses the blur.
    build: { cssTarget: ["chrome111", "edge111", "firefox114", "safari16"] },
    // pnpm keeps react-dom out of the root; pre-bundle it so islands hydrate in dev.
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "lucide-react"],
    },
  },
});
