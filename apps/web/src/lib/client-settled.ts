import type { ClientDirective } from "astro";

/**
 * `client:settled`: hydrate once the page has loaded and the island is within
 * 800px of the screen. Astro's own `client:visible` starts at once for an
 * island near the first screen, so its scripts take bandwidth from the fonts
 * and hold up the hero.
 */
const settled: ClientDirective = (load, _opts, el) => {
  const watch = () => {
    const io = new IntersectionObserver(
      async (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        const hydrate = await load();
        await hydrate();
      },
      { rootMargin: "800px" },
    );
    // astro-island is display: contents, so it has no box of its own to observe.
    for (const child of el.children) io.observe(child);
  };
  if (document.readyState === "complete") watch();
  else window.addEventListener("load", watch, { once: true });
};
export default settled;
