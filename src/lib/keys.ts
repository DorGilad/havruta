/**
 * Two-key navigation shortcuts ("g" then a letter), like many web apps.
 * Pure helpers so they can be tested without a browser.
 */
export const GO_KEYS: Record<string, string> = {
  d: "#/", // dashboard
  c: "#/calendar",
  g: "#/grades",
  r: "#/groups",
  f: "#/focus",
  s: "#/settings",
};

/** The route for the second key after "g", or null. */
export function goTarget(key: string): string | null {
  return GO_KEYS[key.toLowerCase()] ?? null;
}

/** True when a key press belongs to a text field and must not trigger shortcuts. */
export function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  if (!el || typeof el !== "object") return false;
  const tag = (el.tagName ?? "").toUpperCase();
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return true;
  return Boolean(el.isContentEditable);
}

/** The Latin letter of the physical key, so shortcuts work on a Hebrew keyboard layout too. */
export function keyLetter(e: { key: string; code?: string }): string {
  if (e.code && /^Key[A-Z]$/.test(e.code)) return e.code.slice(3).toLowerCase();
  return e.key.toLowerCase();
}

/** "?" on any layout (Shift + the slash key). */
export function isHelpKey(e: { key: string; code?: string; shiftKey?: boolean }): boolean {
  return e.key === "?" || (e.code === "Slash" && Boolean(e.shiftKey));
}
