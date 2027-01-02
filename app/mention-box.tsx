"use client";
import { useRef, useState } from "react";

// A comment box that suggests teammates after "@".
export default function MentionBox({ names }: { names: string[] }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [typed, setTyped] = useState<string | null>(null);
  const hits = typed === null ? [] : names.filter((n) => n.startsWith(typed)).slice(0, 6);

  function look() {
    const box = ref.current!;
    const found = /(?:^|\s)@([a-z0-9._+-]*)$/i.exec(box.value.slice(0, box.selectionStart));
    setTyped(found ? found[1].toLowerCase() : null);
  }
  function pick(name: string) {
    const box = ref.current!;
    const end = box.selectionStart;
    box.setRangeText(`@${name} `, end - typed!.length - 1, end, "end");
    box.focus();
    setTyped(null);
  }

  return (
    <div className="mentions">
      <textarea ref={ref} name="body" rows={3} maxLength={4000} required aria-label="Add a comment"
        placeholder="Share feedback or suggest a change. Type @ to mention someone."
        onInput={look} onClick={look} onKeyUp={(e) => e.key.startsWith("Arrow") && look()}
        onKeyDown={(e) => {
          if (!hits.length) return;
          if (e.key === "Tab" || e.key === "Enter") { e.preventDefault(); pick(hits[0]); }
          if (e.key === "Escape") setTyped(null);
        }} />
      {!!hits.length && (
        <ul>
          {hits.map((n) => (
            <li key={n}><button type="button" className="link" onMouseDown={(e) => e.preventDefault()} onClick={() => pick(n)}>@{n}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
