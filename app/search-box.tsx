"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import Modal from "./modal";
import { search, type Hit } from "./search";

export default function SearchBox({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const router = useRouter();
  const close = () => { setOpen(false); setQ(""); setHits([]); };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setOpen(true); }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, []);

  // Wait for a pause in typing, and ignore answers to older text.
  useEffect(() => {
    let current = true;
    const timer = setTimeout(() => search(orgId, q).then((h) => current && setHits(h)).catch(() => {}), 200);
    return () => { current = false; clearTimeout(timer); };
  }, [orgId, q]);

  return (
    <>
      <button type="button" className="search-trigger" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 4 4" /></svg>
        <span>Search repositories, work items, pull requests</span>
        <kbd>Ctrl K</kbd>
      </button>
      {open && (
        <Modal title="Search" onClose={close}>
          <form onSubmit={(e) => { e.preventDefault(); if (hits[0]) { router.push(hits[0].href); close(); } }}>
            <input className="search-input" value={q} onChange={(e) => setQ(e.target.value)} autoFocus
              placeholder="Type a name, title or F-number" aria-label="Search" />
          </form>
          <ul className="hits">
            {hits.map((h, i) => (
              <li key={i}><Link href={h.href} onClick={close}><span className="tag">{h.kind}</span>{h.label}</Link></li>
            ))}
          </ul>
          {q.trim().length >= 2 && !hits.length && <p className="muted">No matches.</p>}
        </Modal>
      )}
    </>
  );
}
