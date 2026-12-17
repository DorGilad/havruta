/**
 * A soft colour and icon for each study group, chosen when it is created.
 * Kept on this device (and in the backup); never sent with the group, so members may pick their own.
 */
import { useLiveQuery } from "dexie-react-hooks";
import { getKV, setKV } from "../db/db";

export const GROUP_COLORS = [
  { id: "sky", bg: "#eaf3fb", ring: "#c9dff2", ink: "#2f6a9e" },
  { id: "mint", bg: "#e8f6ee", ring: "#c4e7d2", ink: "#23784a" },
  { id: "peach", bg: "#fdf0e6", ring: "#f4d5bd", ink: "#9a5a26" },
  { id: "lavender", bg: "#f1eefb", ring: "#d9d1f3", ink: "#5d4aa8" },
  { id: "rose", bg: "#fbeef1", ring: "#f1cfd8", ink: "#a23b5a" },
  { id: "sand", bg: "#f8f3e6", ring: "#e9dcb9", ink: "#7d6420" },
] as const;
export const GROUP_ICONS = ["👥", "📚", "🧠", "🧪", "💻", "📐", "🎯", "☕"] as const;

export interface GroupLook { color: number; icon: number }
const KEY = "groups.looks";

/** A stable default from the group id, so a group joined by link still gets a colour. */
export function defaultLook(id: string): GroupLook {
  let h = 0;
  for (const ch of id) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return { color: h % GROUP_COLORS.length, icon: 0 };
}

export function lookOf(id: string, all: Record<string, GroupLook> | undefined) {
  const l = all?.[id] ?? defaultLook(id);
  return { color: GROUP_COLORS[l.color % GROUP_COLORS.length], icon: GROUP_ICONS[l.icon % GROUP_ICONS.length] };
}

export const useGroupLooks = () => useLiveQuery(() => getKV<Record<string, GroupLook>>(KEY, {}), []) ?? {};

export async function setGroupLook(id: string, look: GroupLook) {
  const all = await getKV<Record<string, GroupLook>>(KEY, {});
  await setKV(KEY, { ...all, [id]: look });
}
