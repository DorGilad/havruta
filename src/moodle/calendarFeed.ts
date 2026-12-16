/**
 * Live calendar subscription. Moodle serves the user's calendar as iCalendar at a fixed address;
 * Google, Apple and Outlook fetch it from Moodle directly and remind the user even when Havruta is closed.
 * No Havruta server is involved.
 */
export function calendarFeedUrl(siteUrl: string, userId: number, token: string): string {
  const u = new URL(`${siteUrl.replace(/\/+$/, "")}/calendar/export_execute.php`);
  u.searchParams.set("userid", String(userId));
  u.searchParams.set("authtoken", token);
  u.searchParams.set("preset_what", "all");
  u.searchParams.set("preset_time", "recentupcoming");
  return u.toString();
}

/** webcal:// makes Apple Calendar (and most desktop calendars) offer to subscribe. */
export const webcalUrl = (feed: string) => feed.replace(/^https?:\/\//, "webcal://");

export const googleSubscribeUrl = (feed: string) => `https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcalUrl(feed))}`;

export const outlookSubscribeUrl = (feed: string, name: string) =>
  `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(feed)}&name=${encodeURIComponent(name)}`;
