"use client";
import { useRef, useState } from "react";
import { useFormStatus } from "react-dom";
import Modal from "./modal";

// Asks in a modal before submitting the surrounding form.
export default function ConfirmButton({ message, children, danger = true }: {
  message: string; children: React.ReactNode; danger?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const { pending } = useFormStatus();
  return (
    <>
      <button type="button" ref={trigger} className="ghost" disabled={pending} onClick={() => setOpen(true)}>
        {pending ? "Working…" : children}
      </button>
      {open && (
        <Modal title={typeof children === "string" ? children : "Please confirm"} onClose={() => setOpen(false)}>
          <p>{message}</p>
          <footer>
            <button type="button" className="ghost" onClick={() => setOpen(false)} autoFocus>Cancel</button>
            <button type="button" className={danger ? "danger" : ""}
              onClick={() => { setOpen(false); trigger.current?.form?.requestSubmit(); }}>
              {children}
            </button>
          </footer>
        </Modal>
      )}
    </>
  );
}
