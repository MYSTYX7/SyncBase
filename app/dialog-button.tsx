"use client";
import { useEffect, useState } from "react";
import Modal from "./modal";

// A button that opens its form in a modal, and closes it once the form is sent.
export default function DialogButton({ label, title, className = "", open: initial = false, children }: {
  label: React.ReactNode; title: string; className?: string; open?: boolean; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => { if (initial) setOpen(true); }, [initial]); // after mount: dialogs need the browser
  return (
    <>
      <button type="button" className={className} onClick={() => setOpen(true)}>{label}</button>
      {open && (
        <Modal title={title} onClose={() => setOpen(false)}>
          <div onSubmit={() => setTimeout(() => setOpen(false))}>{children}</div>
        </Modal>
      )}
    </>
  );
}
