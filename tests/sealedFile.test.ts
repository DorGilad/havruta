import { describe, expect, it } from "vitest";
import { directUrl, isSealedRef, openSealed, openedBlob, safePreview, sealBytes } from "../src/social/sealedFile";
import { cleanAttachments } from "../src/social/nostr";

const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>');

describe("encrypted group attachments", () => {
  it("round-trips the bytes and the name and type", async () => {
    const { blob, ref } = await sealBytes("סיכום.png", "image/png", png);
    expect(isSealedRef(ref)).toBe(true);
    expect(new TextDecoder().decode(blob)).not.toContain("סיכום");
    const o = await openSealed(blob, ref);
    expect(o.name).toBe("סיכום.png");
    expect(o.type).toBe("image/png");
    expect([...o.bytes]).toEqual([...png]);
  });

  it("refuses a changed blob before decrypting, and a wrong key", async () => {
    const { blob, ref } = await sealBytes("a.pdf", "application/pdf", png);
    const bad = blob.slice(); bad[bad.length - 1] ^= 1;
    await expect(openSealed(bad, ref)).rejects.toThrow("TAMPERED");
    const other = await sealBytes("b", "", png);
    await expect(openSealed(blob, { ...ref, k: other.ref.k })).rejects.toThrow("BAD_KEY");
  });

  it("previews only PNG, JPEG and PDF, by their bytes", async () => {
    expect(safePreview(png)).toBe("image/png");
    expect(safePreview(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(safePreview(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(safePreview(svg)).toBeNull();
    expect(safePreview(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    // an SVG that claims to be a PNG is still only a download
    const { blob, ref } = await sealBytes("x.png", "image/png", svg);
    const shown = openedBlob(await openSealed(blob, ref));
    expect(shown.inline).toBe(false);
    expect(shown.blob.type).toBe("application/octet-stream");
  });

  it("keeps only well-formed keys from received posts", () => {
    const ok = { k: "A".repeat(43), iv: "B".repeat(16), sha256: "c".repeat(64) };
    const [a, b] = cleanAttachments([{ name: "x", url: "https://example.com/x", sealed: ok }, { name: "y", url: "https://example.com/y", sealed: { k: "short" } }])!;
    expect(a.sealed).toEqual(ok);
    expect(b.sealed).toBeUndefined();
  });

  it("turns share links into direct download links", () => {
    expect(directUrl("https://www.dropbox.com/scl/fi/abc/x.hvenc?rlkey=1&dl=0")).toBe("https://www.dropbox.com/scl/fi/abc/x.hvenc?rlkey=1&raw=1");
    expect(directUrl("https://drive.google.com/file/d/ID123/view?usp=drivesdk")).toBe("https://drive.google.com/uc?export=download&id=ID123");
  });
});
