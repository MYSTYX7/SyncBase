"use client";
import { useActionState, useState } from "react";

// Keeps what was typed if saving fails.
export default function DocForm({ action, title, body, base }: {
  action: (error: string, form: FormData) => Promise<string>; title: string; body: string; base: string;
}) {
  const [error, save, pending] = useActionState(action, "");
  const [name, setName] = useState(title);
  const [text, setText] = useState(body);
  const [opened] = useState(base); // the version this edit started from
  return (
    <form action={save} className="panel stack-form">
      {error && <p className="notice" role="alert">{error}</p>}
      <input type="hidden" name="base" value={opened} />
      <label className="field"><span>Title</span>
        <input name="title" value={name} onChange={(e) => setName(e.target.value)} maxLength={120} required />
      </label>
      <label className="field"><span>Content (headings with #, lists with -, code with ```)</span>
        <textarea name="body" rows={18} maxLength={50000} value={text} onChange={(e) => setText(e.target.value)} />
      </label>
      <div><button disabled={pending}>{pending ? "Saving…" : "Save page"}</button></div>
    </form>
  );
}
