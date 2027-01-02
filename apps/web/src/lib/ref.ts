/**
 * Carries where a visitor came from into the app, so a signup can be credited
 * to it: `?ref=producthunt` (or `utm_source`) on this page is added to every
 * link to the studio. Product Hunt is also recognised by referrer, for links
 * that lost the tag. Nothing is stored: the tag lives in the URLs only.
 */
import { APP_URL } from "./site";

function read(): string | null {
  const params = new URLSearchParams(window.location.search);
  for (const key of ["ref", "utm_source"]) {
    const tag = params.get(key)?.trim().toLowerCase();
    if (tag && /^[a-z0-9][a-z0-9_.-]{0,39}$/.test(tag)) return tag;
  }
  try {
    const host = new URL(document.referrer).hostname;
    if (host === "producthunt.com" || host.endsWith(".producthunt.com")) return "producthunt";
  } catch {
    // No referrer.
  }
  return null;
}

const tag = read();

export function withRef(href: string): string {
  if (!tag) return href;
  const url = new URL(href);
  url.searchParams.set("ref", tag);
  return url.toString();
}

if (tag) {
  document
    .querySelectorAll<HTMLAnchorElement>(`a[href^="${APP_URL}"]`)
    .forEach((a) => (a.href = withRef(a.href)));
}
