/** Sharing to WhatsApp with a wa.me link. Course messages carry no personal details. */
export const SITE_URL = "https://havruta-app.github.io/";

export function whatsappUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

/** True for a link that carries a group key (`#join=`): whoever receives it can read the group. */
export function carriesGroupKey(text: string): boolean {
  return /#join=/.test(text);
}
