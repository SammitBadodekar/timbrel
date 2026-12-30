import React from "react";
import ReactDOM from "react-dom/client";
import { createRouter, RouterProvider } from "@tanstack/react-router";
import { QueryClientProvider } from "@tanstack/react-query";
import { routeTree } from "./routeTree.gen";
import { queryClient } from "./lib/queries";
import { initMonitoring } from "./lib/analytics";
import { transitionTypes } from "./lib/pageTransition";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource-variable/inter-tight";
import "@fontsource/geist-mono/400.css";
import "@fontsource/geist-mono/500.css";
import "@fontsource/instrument-serif/400-italic.css";
import "./assets/main.css";
// A view transition the browser skips (the viewport resized as a phone's URL bar
// collapsed, or a second navigation started) rejects its promises with an
// AbortError/InvalidStateError. The page itself is fine, so don't report it.
window.addEventListener("unhandledrejection", (e) => {
  const r = e.reason as { name?: string; message?: string } | undefined;
  if (
    (r?.name === "AbortError" || r?.name === "InvalidStateError") &&
    /transition/i.test(r.message ?? "")
  )
    e.preventDefault();
});
const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  defaultViewTransition: { types: transitionTypes },
  scrollRestoration: true,
});
initMonitoring(router);
declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}
ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  </React.StrictMode>,
);
