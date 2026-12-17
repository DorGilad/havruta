import { foldLine, icsDate, icsText } from "../reminders";

export interface OfficeHoursPlan {
  days: number[]; // 0 = Sunday
  start: string; // "14:00"
  end: string; // "16:00"
  slotMin: number; // 0 = one block
  weeks: number;
  from: string; // "2026-12-20" (local date)
  place: string;
  course: string;
}
export interface Slot { start: Date; end: Date }

const hm = (s: string) => { const [h, m] = s.split(":").map(Number); return h * 60 + (m || 0); };

/** Every slot in the plan, in local time, sorted. */
export function makeSlots(p: OfficeHoursPlan): Slot[] {
  const a = hm(p.start), b = hm(p.end);
  if (!(b > a) || !p.days.length || p.weeks < 1) return [];
  const step = p.slotMin > 0 ? p.slotMin : b - a;
  const [y, mo, d] = p.from.split("-").map(Number);
  const first = new Date(y, mo - 1, d);
  const out: Slot[] = [];
  for (let i = 0; i < p.weeks * 7; i++) {
    const day = new Date(first.getFullYear(), first.getMonth(), first.getDate() + i);
    if (!p.days.includes(day.getDay())) continue;
    for (let m = a; m + step <= b; m += step) {
      const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), 0, m);
      out.push({ start, end: new Date(start.getTime() + step * 60_000) });
    }
    if (out.length > 500) break;
  }
  return out;
}

export function officeHoursIcs(p: OfficeHoursPlan, slots: Slot[], title: string, nowSec = Math.floor(Date.now() / 1000)): string {
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Havruta//Office hours//HE", "CALSCALE:GREGORIAN", "METHOD:PUBLISH"];
  for (const s of slots) {
    const sec = Math.floor(s.start.getTime() / 1000);
    lines.push("BEGIN:VEVENT", `UID:havruta-oh-${sec}-${p.course.replace(/[^\w.-]/g, "_").slice(0, 40)}@havruta-app.github.io`, `DTSTAMP:${icsDate(nowSec)}`,
      `DTSTART:${icsDate(sec)}`, `DTEND:${icsDate(Math.floor(s.end.getTime() / 1000))}`, `SUMMARY:${icsText(`${title} · ${p.course}`)}`);
    if (p.place.trim()) lines.push(`LOCATION:${icsText(p.place.trim())}`);
    lines.push("END:VEVENT");
  }
  lines.push("END:VCALENDAR");
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
