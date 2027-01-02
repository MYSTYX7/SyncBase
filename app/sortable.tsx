"use client";
import { useState, useTransition } from "react";

// Drag a row, or use its arrows. The new order shows at once and is then saved.
export default function Sortable({ rows, save, editable }: {
  rows: { key: number; node: React.ReactNode }[]; save: (order: number[]) => Promise<void>; editable: boolean;
}) {
  const keys = rows.map((r) => r.key);
  const [moved, setMoved] = useState<{ from: string; order: number[] } | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  // A local order is only kept while the server's list is the one it was made from.
  const order = moved?.from === keys.join() ? moved.order : keys;

  function move(key: number, to: number) {
    if (to < 0 || to >= order.length || order[to] === key) return;
    const next = order.filter((k) => k !== key);
    next.splice(to, 0, key);
    setMoved({ from: keys.join(), order: next });
    setFailed(false);
    start(() => save(next).catch(() => { setMoved(null); setFailed(true); }));
  }

  return (
    <>
      <p className="muted" role="status">{failed ? "Could not save the order. Try again." : pending ? "Saving order…" : ""}</p>
      <ol className="list sortable">
        {order.map((key, i) => (
          <li key={key} draggable={editable} className={drag === key ? "dragging" : ""}
            onDragStart={(e) => { setDrag(key); e.dataTransfer.setData("text/plain", String(key)); }}
            onDragEnd={() => setDrag(null)}
            onDragOver={(e) => editable && drag !== null && e.preventDefault()}
            onDrop={(e) => { e.preventDefault(); if (drag !== null) move(drag, i); setDrag(null); }}>
            {editable && <span className="grip" aria-hidden="true">⠿</span>}
            <b className="place">{i + 1}</b>
            {rows.find((r) => r.key === key)?.node}
            {editable && (
              <span className="arrows">
                <button type="button" className="ghost" disabled={i === 0 || pending} onClick={() => move(key, i - 1)} aria-label="Move up">↑</button>
                <button type="button" className="ghost" disabled={i === order.length - 1 || pending} onClick={() => move(key, i + 1)} aria-label="Move down">↓</button>
              </span>
            )}
          </li>
        ))}
      </ol>
    </>
  );
}
