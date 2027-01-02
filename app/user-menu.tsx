"use client";
import Link from "next/link";
import { useEffect, useRef } from "react";
import { signOut } from "./actions";

export type Me = { name: string; email: string; photo?: string | null };

export default function UserMenu({ orgId, me }: { orgId: string; me: Me }) {
  const ref = useRef<HTMLDetailsElement>(null);
  const close = () => ref.current?.removeAttribute("open");
  useEffect(() => {
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) close();
    };
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", away);
    return () => { document.removeEventListener("pointerdown", away); document.removeEventListener("keydown", away); };
  }, []);
  return (
    <details className="menu user" ref={ref}>
      <summary aria-label="Your account">
        {me.photo ? <img className="avatar" src={me.photo} alt="" referrerPolicy="no-referrer" />
          : <span className="avatar">{me.name[0]?.toUpperCase()}</span>}
      </summary>
      <div>
        <p><strong>{me.name}</strong><span className="muted">{me.email}</span></p>
        <Link href={`/org/${orgId}/profile`} onClick={close}>Your profile</Link>
        <Link href="/" onClick={close}>Switch organization</Link>
        <form action={signOut}><button className="link">Sign out</button></form>
      </div>
    </details>
  );
}
