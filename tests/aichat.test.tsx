import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { Markdown } from "../src/components/Markdown";
import { groupContext, roomContext } from "../src/components/aiContext";
import { roughTokens } from "../src/llm/client";

describe("AI chat helpers", () => {
  it("renders Markdown safely", () => {
    const html = renderToStaticMarkup(<Markdown text={"## כותרת\n- **חשוב** ו-`x`\n- שני\n\n1. א\n2. ב\n\n<script>alert(1)</script>\n| a | b |\n|---|---|\n| 1 | 2 |\n```\ncode <b>\n```\n| broken line"} />);
    expect(html).toContain("<strong>חשוב</strong>");
    expect(html).toContain("<ol");
    expect(html).toContain("<table");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("code &lt;b&gt;");
    expect(html).toContain("| broken line"); // odd lines don't stall the parser
  });

  it("never sends member names to the AI", () => {
    const ctx = groupContext([
      { id: "1", author: "pk-a", kind: "question", title: "שאלה", body: "איך פותרים?", createdAt: 1797000000, staffClaim: undefined },
      { id: "2", author: "pk-b", kind: "answer", body: "ככה", createdAt: 1797000100, parentId: "1", staffClaim: "דנה" },
      { id: "3", author: "pk-a", kind: "discussion", body: "תודה", createdAt: 1797000200, staffClaim: undefined },
    ]);
    expect(ctx).toContain("Member 1");
    expect(ctx).toContain("Member 2 (teaching staff)");
    expect(ctx).not.toContain("דנה");
    expect(ctx.match(/Member 1/g)).toHaveLength(2);
    const room = roomContext("נקודה", [{ from: "x", text: "היי", mine: false }, { from: "me", text: "שלום", mine: true }]);
    expect(room).toContain("Member 1: היי");
    expect(room).toContain("Me: שלום");
  });

  it("estimates Hebrew as heavier than English", () => {
    expect(roughTokens("שלום עולם שלום עולם")).toBeGreaterThan(roughTokens("hello world hello"));
  });
});
