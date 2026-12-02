/**
 * Every fact the legal pages (/terms, /privacy, /cookies, /acceptable-use)
 * can't know from the code lives here, so there is one place to fill in.
 *
 * TODO(founder): replace each "[…]" placeholder below, bump `lastUpdated`,
 * and have a qualified lawyer review all four pages before launch. Until
 * then every page shows a "Draft. Pending legal review." notice.
 */
export const LEGAL = {
  /** The company or person that operates Timbrel and contracts with users. */
  entity: "[LEGAL ENTITY]",
  /** Registered postal address, shown as the controller's address. */
  address: "[ADDRESS]",
  /** e.g. "England and Wales" or "the State of Delaware, USA". Also names the courts. */
  governingLaw: "[GOVERNING LAW]",
  /** Address for legal, privacy and copyright notices. */
  contactEmail: "[CONTACT EMAIL]",
  /** ISO date the current text took effect. */
  lastUpdated: "2026-12-02",
  /** Flip to false once a lawyer has signed off; hides the draft notice. */
  draft: true,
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
