"use client";
import { useEffect, useRef, useState } from "react";

const iso = (d: Date) => d.toISOString().slice(0, 10);
const utc = (s: string) => new Date(`${s}T00:00:00Z`);
const show = (d: Date, o: Intl.DateTimeFormatOptions) => d.toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
const today = () => new Date().toLocaleDateString("en-CA");

export default function DateField({ name, label, defaultValue = "" }: {
  name: string; label: string; defaultValue?: string;
}) {
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => box.current?.contains(e.target as Node) || setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const first = utc(`${month || (value || "2000-01-01").slice(0, 7)}-01`);
  const move = (by: number) => {
    const d = new Date(first);
    d.setUTCMonth(d.getUTCMonth() + by);
    setMonth(iso(d).slice(0, 7));
  };
  const pick = (v: string) => { setValue(v); setOpen(false); };
  const lead = (first.getUTCDay() + 6) % 7; // weeks start on Monday
  const days = Array.from({ length: 42 }, (_, i) => new Date(first.getTime() + (i - lead) * 86400000));

  return (
    <div className="field date" ref={box}>
      <span>{label}</span>
      <input type="hidden" name={name} value={value} />
      <button type="button" className="date-input" aria-expanded={open} aria-label={`${label}: ${value || "not set"}`}
        onClick={() => { setMonth((value || today()).slice(0, 7)); setOpen(!open); }}>
        <b className={value ? "" : "empty-value"}>
          {value ? show(utc(value), { day: "numeric", month: "short", year: "numeric" }) : "Select date"}
        </b>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v14H4V6a1 1 0 0 1 1-1zM4 10h16M8 3v4m8-4v4" /></svg>
      </button>
      {open && (
        <div className="picker" role="dialog" aria-label={label}>
          <div className="picker-head">
            <button type="button" onClick={() => move(-1)} aria-label="Previous month">‹</button>
            <strong>{show(first, { month: "long", year: "numeric" })}</strong>
            <button type="button" onClick={() => move(1)} aria-label="Next month">›</button>
          </div>
          <div className="picker-grid">
            {["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"].map((d) => <em key={d}>{d}</em>)}
            {days.map((d) => (
              <button type="button" key={iso(d)} onClick={() => pick(iso(d))}
                className={[d.getUTCMonth() !== first.getUTCMonth() && "other", iso(d) === today() && "today",
                  iso(d) === value && "selected"].filter(Boolean).join(" ")}
                aria-label={show(d, { day: "numeric", month: "long", year: "numeric" })}>
                {d.getUTCDate()}
              </button>
            ))}
          </div>
          <div className="picker-foot">
            <button type="button" onClick={() => pick(today())}>Today</button>
            <button type="button" onClick={() => pick("")}>Clear</button>
          </div>
        </div>
      )}
    </div>
  );
}
