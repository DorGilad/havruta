/**
 * The course's lecturers and TAs in the header, with email when the university shows it to students.
 * Comes from the Moodle participant list (refreshed when the course opens); kept on this device only.
 */
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLiveQuery } from "dexie-react-hooks";
import { getKV } from "../db/db";
import type { StaffContact } from "../moodle/sync";
import { toast } from "./fx";

export function StaffContacts({ courseId }: { courseId: string }) {
  const { t } = useTranslation();
  const list = useLiveQuery(() => getKV<StaffContact[]>(`staff.contacts.${courseId}`, []), [courseId]) ?? [];
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close); document.addEventListener("keydown", close);
    return () => { document.removeEventListener("mousedown", close); document.removeEventListener("keydown", close); };
  }, [open]);
  if (!list.length) return null;
  const first = list[0];
  const copy = async (email: string) => { try { await navigator.clipboard.writeText(email); toast(t("common.copied")); } catch { /* the address is visible to copy by hand */ } };
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}
        className="inline-flex max-w-full items-center gap-1 rounded-full bg-white/70 px-2 py-0.5 text-slate-700 hover:bg-white">
        <span aria-hidden>🎓</span>
        <span className="truncate">{list.length === 1 ? first.name : t("staffc.count", { count: list.length })}</span>
        {list.some((s) => s.email) && <span aria-hidden>· ✉️</span>}
        <span aria-hidden className="text-slate-400">▾</span>
      </button>
      {open && (
        <div role="dialog" aria-label={t("staffc.title")} className="absolute start-0 top-full z-30 mt-1 w-72 max-w-[calc(100vw-2rem)] animate-pop rounded-2xl bg-white p-2 shadow-lg ring-1 ring-slate-200">
          <div className="px-2 pb-1 pt-1 text-xs font-semibold text-slate-500">{t("staffc.title")}</div>
          <ul className="space-y-0.5">
            {list.map((s, i) => (
              <li key={i} className="rounded-xl px-2 py-2 hover:bg-slate-50">
                <div className="break-words text-sm font-medium text-slate-800">{s.name}</div>
                {s.role && <div className="text-xs text-slate-500">{s.role}</div>}
                {s.email ? (
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <a href={`mailto:${encodeURIComponent(s.email).replace(/%40/g, "@")}`} className="break-all text-xs text-brand-700 hover:underline" dir="ltr">{s.email}</a>
                    <button type="button" onClick={() => void copy(s.email!)} className="rounded-md px-1.5 py-0.5 text-[11px] text-slate-500 hover:bg-slate-100">📋 {t("common.copy")}</button>
                  </div>
                ) : <div className="mt-0.5 text-[11px] text-slate-400">{t("staffc.noEmail")}</div>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
