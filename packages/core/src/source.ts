/** A referral tag from a link ("producthunt"), or null when absent or malformed. */
export function parseSource(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const tag = value.trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_.-]{0,39}$/.test(tag) ? tag : null;
}
