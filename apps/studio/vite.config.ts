import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import { fileURLToPath, URL } from "node:url";
/**
 * First-load head start for people far from the server: the session check
 * leaves with the HTML instead of waiting for the app's code (lib/api.ts picks
 * it up), and the sign-in page's files load alongside that code when this
 * browser has no sign-in on record (lib/auth.ts keeps the mark).
 */
function headStart(): Plugin {
  return {
    name: "timbrel-head-start",
    apply: "build",
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        if (process.env.VITE_MOCK === "1") return html;
        const chunks = Object.values(bundle ?? {}).filter((c) => c.type === "chunk");
        const login = chunks.find((c) =>
          c.facadeModuleId?.includes("/routes/login.tsx?tsr-split=component"),
        );
        if (!login) throw new Error("head start: sign-in chunk not found");
        const entry = chunks.find((c) => c.isEntry);
        const js = [login.fileName, ...login.imports].filter((f) => f !== entry?.fileName);
        // The two faces the sign-in heading and form are set in.
        const fonts = Object.keys(bundle ?? {}).filter((f) =>
          /\/(inter-tight-latin-wght-normal|instrument-serif-latin-400-italic)-[^/]*\.woff2$/.test(f),
        );
        const css = [...(login.viteMetadata?.importedCss ?? [])];
        const code = `(function(){var p=location.pathname;if(p!=="/login")window.__me=fetch("/api/me",{credentials:"same-origin"}).catch(function(){});var known;try{known=localStorage.getItem("timbrel-signed-in")}catch(e){}if(known)return;function add(r,h,a){var l=document.createElement("link");l.rel=r;l.href="/"+h;if(a)l.as=a;l.crossOrigin="";document.head.appendChild(l)}${JSON.stringify(js)}.forEach(function(h){add("modulepreload",h)});${JSON.stringify(css)}.forEach(function(h){add("preload",h,"style")});${JSON.stringify(fonts)}.forEach(function(h){add("preload",h,"font")})})()`;
        // A normal stylesheet holds back the first paint, the loading logo
        // included. "print" doesn't; it applies once loaded, and main.tsx
        // waits for that before it renders.
        return html
          .replace(
            /<link rel="stylesheet"([^>]*)>/g,
            (_, rest: string) =>
              `<link rel="preload" as="style"${rest}><link rel="stylesheet" data-app-css media="print" onload="this.media='all'"${rest}>`,
          )
          // After the charset meta, which must come early in the file.
          .replace("<title>", () => `<script>${code}</script><title>`);
      },
    },
  };
}
export default defineConfig({
  plugins: [
    headStart(),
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
