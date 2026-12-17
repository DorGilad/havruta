import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { BOARD_H, BOARD_W, COLORS, thin, type Stroke } from "../social/board";
import type { StudyRoom } from "../social/rtc";
import { Button } from "./ui";

const WIDTHS = [3, 6, 14];

function paint(ctx: CanvasRenderingContext2D, s: Stroke) {
  const eraser = s.c === COLORS.length - 1;
  ctx.globalCompositeOperation = eraser ? "destination-out" : "source-over";
  ctx.globalAlpha = s.marker && !eraser ? 0.35 : 1;
  ctx.strokeStyle = COLORS[s.c];
  ctx.lineWidth = eraser ? s.w * 3 : s.marker ? s.w * 3 : s.w;
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.beginPath();
  ctx.moveTo(s.pts[0], s.pts[1]);
  if (s.pts.length === 2) ctx.lineTo(s.pts[0] + 0.1, s.pts[1]);
  for (let i = 2; i < s.pts.length; i += 2) ctx.lineTo(s.pts[i], s.pts[i + 1]);
  ctx.stroke();
}

/** Shared whiteboard: each finished stroke goes to everyone in the room over the data channels. */
export default function Whiteboard({ room }: { room: StudyRoom }) {
  const { t } = useTranslation();
  const canvas = useRef<HTMLCanvasElement>(null);
  const live = useRef<number[] | null>(null);
  const mine = useRef<string[]>([]);
  const [color, setColor] = useState(0);
  const [width, setWidth] = useState(0);
  const [marker, setMarker] = useState(false);
  const [, force] = useState(0);
  useEffect(() => room.subscribe(() => force((n) => n + 1)), [room]);

  const redraw = () => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, BOARD_W, BOARD_H);
    for (const s of room.board.strokes) paint(ctx, s);
    if (live.current) paint(ctx, { id: "live", ts: 0, c: color, w: WIDTHS[width], marker, pts: live.current });
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
  };
  useEffect(redraw);

  const at = (e: React.PointerEvent) => {
    const r = canvas.current!.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * BOARD_W), Math.round(((e.clientY - r.top) / r.height) * BOARD_H)];
  };
  const down = (e: React.PointerEvent) => { canvas.current!.setPointerCapture(e.pointerId); live.current = at(e); redraw(); };
  const move = (e: React.PointerEvent) => { if (!live.current) return; live.current.push(...at(e)); redraw(); };
  const up = () => {
    const pts = live.current;
    live.current = null;
    if (!pts) return;
    // Never earlier than the last clear, even if this device's clock is behind.
    const s: Stroke = { id: crypto.randomUUID(), ts: Math.max(Date.now(), room.board.clearedAt + 1), c: color, w: WIDTHS[width], marker, pts: thin(pts) };
    mine.current.push(s.id);
    room.draw(s);
  };
  const undo = () => {
    while (mine.current.length) {
      const id = mine.current.pop()!;
      if (room.board.strokes.some((s) => s.id === id)) { room.undoStroke(id); return; }
    }
  };
  const exportPng = () => {
    const out = document.createElement("canvas");
    out.width = BOARD_W; out.height = BOARD_H;
    const ctx = out.getContext("2d")!;
    ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, BOARD_W, BOARD_H);
    ctx.drawImage(canvas.current!, 0, 0);
    const a = document.createElement("a");
    a.href = out.toDataURL("image/png"); a.download = "havruta-board.png"; a.click();
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5" role="toolbar" aria-label={t("board.tools")}>
        {COLORS.slice(0, -1).map((c, i) => (
          <button key={c} type="button" aria-label={t("board.color", { n: i + 1 })} aria-pressed={color === i} onClick={() => setColor(i)}
            className={`h-7 w-7 rounded-full ring-offset-2 ${color === i ? "ring-2 ring-brand-600" : "ring-1 ring-slate-300"}`} style={{ background: c }} />
        ))}
        <Button variant={color === COLORS.length - 1 ? "primary" : "subtle"} className="!px-2 !py-1 text-xs" aria-pressed={color === COLORS.length - 1} onClick={() => setColor(COLORS.length - 1)}>🧽 {t("board.eraser")}</Button>
        <Button variant={marker ? "primary" : "subtle"} className="!px-2 !py-1 text-xs" aria-pressed={marker} onClick={() => setMarker(!marker)}>🖍️ {t("board.marker")}</Button>
        {WIDTHS.map((w, i) => (
          <button key={w} type="button" aria-label={t("board.width", { n: i + 1 })} aria-pressed={width === i} onClick={() => setWidth(i)}
            className={`flex h-7 w-7 items-center justify-center rounded-lg ${width === i ? "bg-brand-100" : "bg-slate-100"}`}>
            <span className="rounded-full bg-slate-800" style={{ width: 3 + i * 4, height: 3 + i * 4 }} />
          </button>
        ))}
        <span className="ms-auto flex gap-1.5">
          <Button variant="subtle" className="!px-2 !py-1 text-xs" onClick={undo}>↶ {t("board.undo")}</Button>
          <Button variant="subtle" className="!px-2 !py-1 text-xs" onClick={() => { if (confirm(t("board.clearConfirm"))) room.clearDrawing(); }}>🗑️ {t("board.clear")}</Button>
          <Button variant="subtle" className="!px-2 !py-1 text-xs" onClick={exportPng}>⬇️ PNG</Button>
        </span>
      </div>
      <canvas ref={canvas} width={BOARD_W} height={BOARD_H} aria-label={t("board.title")}
        className="block aspect-[16/10] w-full touch-none rounded-xl bg-white ring-1 ring-slate-300"
        onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <p className="text-xs text-slate-500">{t("board.note")}</p>
    </div>
  );
}
