/**
 * Where a visitor came from: `?ref=producthunt` (or `utm_source`) on the link
 * that opened the studio. The landing page passes it on to every studio link.
 *
 * Kept in memory only, because the Cookie Policy promises analytics store
 * nothing in the browser. It survives Google and the emailed link by riding on
 * their return address (`withSource`), and the API reads it from there, or from
 * the `x-timbrel-ref` header when a sign-in code creates the account.
 */
import { parseSource } from "@core/source";

function capture(): string | null {
  const url = new URL(window.location.href);
  const source =
    parseSource(url.searchParams.get("ref")) ??
    parseSource(url.searchParams.get("utm_source"));
  if (url.searchParams.has("ref")) {
    url.searchParams.delete("ref");
    window.history.replaceState(window.history.state, "", url.toString());
  }
  return source;
}

export const source = capture();

/** Adds the source to a same-site path: "/" → "/?ref=producthunt". */
export const withSource = (path: string) =>
  source ? `${path}?ref=${source}` : path;
