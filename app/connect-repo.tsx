"use client";
import { useState } from "react";
import Modal from "./modal";
import SubmitButton from "./submit-button";

export default function ConnectRepo({ action, appUrl }: { action: (form: FormData) => void; appUrl: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>Connect repository</button>
      {open && (
        <Modal title="Connect repository" onClose={() => setOpen(false)}>
          <p className="muted">
            First <a href={appUrl} target="_blank">install the GitHub App</a> on the repository, then enter its name.
          </p>
          <form action={action}>
            <label className="field"><span>Repository</span>
              <input name="repo" placeholder="owner/repository" pattern="\s*[^\/\s]+\/[^\/\s]+\s*"
                title="Use the form owner/repository" required autoFocus />
            </label>
            <footer>
              <button type="button" className="ghost" onClick={() => setOpen(false)}>Cancel</button>
              <SubmitButton>Connect</SubmitButton>
            </footer>
          </form>
        </Modal>
      )}
    </>
  );
}
