/**
 * Every fact the legal pages (/terms, /privacy, /cookies, /acceptable-use)
 * can't know from the code lives here, so there is one place to fill in.
 * Bump `lastUpdated` whenever the text of those pages changes.
 */
export const LEGAL = {
  /** The company or person that operates Timbrel and contracts with users. */
  entity: "Sammit Badodekar",
  /** Registered postal address, shown as the controller's address. */
  address: "Kothrud, Pune, India",
  /** The country whose laws govern the Terms. The courts are named in terms.astro. */
  governingLaw: "India",
  /** Address for legal, privacy and copyright notices. */
  contactEmail: "support@timbrel.de",
  /** ISO date the current text took effect. */
  lastUpdated: "2026-12-30",
  /** True shows a "Draft. Pending legal review." notice and hides the pages from search. */
  draft: false,
} as const;

/** True while a value is still an unfilled "[…]" placeholder. */
export const isPlaceholder = (value: string) => /^\[.*\]$/.test(value);

/** The four legal pages, in footer order. */
export const LEGAL_PAGES = [
  { href: "/terms", label: "Terms of Service" },
  { href: "/privacy", label: "Privacy Policy" },
  { href: "/cookies", label: "Cookie Policy" },
  { href: "/acceptable-use", label: "Acceptable Use & Copyright" },
] as const;

export interface TocItem {
  id: string;
  label: string;
}
