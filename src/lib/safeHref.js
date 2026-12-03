// A link address from data (Mapr's replies, user-added stops and landmarks,
// Google ratings, photo credits) only opens if it is a web, mail or phone
// link. Anything else, javascript: or data: above all, would run code or a
// page in the app when tapped, so it becomes no link at all (undefined).
// Security pass item 5, 2026-12-02.
const OK = new Set(['http:', 'https:', 'mailto:', 'tel:']);

export function safeHref(url) {
  if (typeof url !== 'string' || !url.trim()) return undefined;
  try {
    const u = new URL(url.trim());
    return OK.has(u.protocol) ? u.href : undefined;
  } catch {
    return undefined;
  }
}
