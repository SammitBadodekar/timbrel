import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { fileURLToPath, URL } from "node:url";
export default defineConfig({
  plugins: [
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./src", import.meta.url)),
      "@core": fileURLToPath(
        new URL("../../packages/core/src", import.meta.url),
      ),
    },
  },
  server: {
    port: 5173,
    // Quick tunnels are used for local end-to-end runs with Modal/Dodo callbacks.
    allowedHosts: [".trycloudflare.com"],
    watch: { ignored: ["**/e2e/**"] },
    proxy: { "/api": "http://localhost:4100" },
  },
});
