"use client";
import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";

// A centred dialog. The browser traps focus and closes it on Escape; a click outside also closes it.
export default function Modal({ title, onClose, children }: {
  title: string; onClose: () => void; children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => { ref.current?.showModal(); }, []);
  return createPortal(
    <dialog ref={ref} className="modal" aria-labelledby={id} onClose={onClose}
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div>
        <header>
          <h2 id={id}>{title}</h2>
          <button type="button" className="x" onClick={onClose} aria-label="Close">×</button>
        </header>
        {children}
      </div>
    </dialog>,
    document.body,
  );
}
