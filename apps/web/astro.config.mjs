import { defineConfig } from "astro/config";
import react from "@astrojs/react";

// https://astro.build/config
export default defineConfig({
  site: "https://timbrel.samz.in",
  integrations: [react()],
  devToolbar: { enabled: false },
  vite: {
    // pnpm keeps react-dom out of the root; pre-bundle it so islands hydrate in dev.
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "react/jsx-runtime", "lucide-react"],
    },
  },
});
