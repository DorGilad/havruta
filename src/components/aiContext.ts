import type { Post } from "../db/db";

/**
 * A group's posts as context for the AI, without names: authors become "Member 1", "Member 2"…
 * (staff keep that label), so the AI provider never receives who wrote what.
 */
export function groupContext(posts: Pick<Post, "author" | "kind" | "title" | "body" | "createdAt" | "parentId" | "id" | "staffClaim">[], limit = 120_000) {
  const label = new Map<string, string>();
  const who = (p: (typeof posts)[number]) => {
    if (!label.has(p.author)) label.set(p.author, `Member ${label.size + 1}`);
    return `${label.get(p.author)}${p.staffClaim ? " (teaching staff)" : ""}`;
  };
  const lines = posts.map((p) => {
    const reply = p.parentId ? `  ↳ reply ` : "";
    return `${reply}[${new Date(p.createdAt * 1000).toISOString().slice(0, 10)}] ${who(p)} · ${p.kind}${p.title ? ` · ${p.title}` : ""}\n${reply ? "  " : ""}${p.body}`;
  });
  let out = lines.join("\n\n");
  if (out.length > limit) out = "…\n" + out.slice(-limit); // keep the most recent part
  return `# Messages in the study group (oldest first)\n${out || "(no messages yet)"}`;
}

/** The study room's notes and chat, with the same anonymous labels. */
export function roomContext(notes: string, chat: { from: string; text: string; mine: boolean }[]) {
  const label = new Map<string, string>();
  const who = (c: (typeof chat)[number]) => {
    if (c.mine) return "Me";
    if (!label.has(c.from)) label.set(c.from, `Member ${label.size + 1}`);
    return label.get(c.from)!;
  };
  return `# Shared notes\n${notes.trim() || "(empty)"}\n\n# Room chat\n${chat.map((c) => `${who(c)}: ${c.text}`).join("\n") || "(empty)"}`;
}
