"use client";
import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import Modal from "./modal";
import { search, type Hit } from "./search";

export default function SearchBox({ orgId }: { orgId: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const router = useRouter();
  const { repo } = useParams<{ repo?: string }>();
  const [at, setAt] = useState(0);
  const close = () => { setOpen(false); setQ(""); setHits([]); setAt(0); };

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

  const org = `/org/${orgId}`;
  const page = (label: string, href: string) => ({ kind: "Go to", label, href });
  const commands: { kind: string; label: string; href?: string }[] = [
    { kind: "Create", label: "New idea", href: `${org}/ideas?new=1` },
    ...(repo ? [{ kind: "Create", label: "New work item", href: `${org}/r/${repo}/features?new=1` }] : []),
    ...(repo ? ["Overview", "Updates", "Board", "Specs", "Backlog", "Sprints", "Milestones", "Releases", "Roadmap", "Timeline", "Reports", "Pull requests"]
      .map((label) => page(label, `${org}/r/${repo}${({ Overview: "", Board: "/features", "Pull requests": "/pulls" } as Record<string, string>)[label] ?? `/${label.toLowerCase()}`}`)) : []),
    page("Home", org), page("Repositories", `${org}/repos`), page("Idea inbox", `${org}/ideas`),
    page("Settings", `${org}/settings`), page("Your profile", `${org}/profile`),
    { kind: "Action", label: "Switch light or dark theme" },
  ];
  const typed = q.trim().toLowerCase();
  const list: { kind: string; label: string; href?: string }[] = [
    ...(typed.length >= 2 ? hits : []),
    ...commands.filter((c) => `${c.kind} ${c.label}`.toLowerCase().includes(typed)),
  ];
  const active = Math.min(at, Math.max(0, list.length - 1));

  function run(item?: { href?: string }) {
    if (!item) return;
    if (item.href) router.push(item.href);
    else document.querySelector<HTMLButtonElement>("button.theme")?.click();
    close();
  }
  function keys(e: React.KeyboardEvent) {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (step && list.length) {
      e.preventDefault();
      const next = (active + step + list.length) % list.length;
      setAt(next);
      document.getElementById(`cmd-${next}`)?.scrollIntoView({ block: "nearest" });
    }
    if (e.key === "Enter") { e.preventDefault(); run(list[active]); }
  }

  return (
    <>
      <button type="button" className="search-trigger" onClick={() => setOpen(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zm5 12 4 4" /></svg>
        <span>Search or jump to a page</span>
        <kbd>Ctrl K</kbd>
      </button>
      {open && (
        <Modal title="Search and commands" onClose={close}>
          <input className="search-input" value={q} autoFocus onKeyDown={keys}
            onChange={(e) => { setQ(e.target.value); setAt(0); }}
            placeholder="Type a command, title or F-number" aria-label="Search and commands"
            role="combobox" aria-expanded="true" aria-controls="cmd-list" aria-activedescendant={`cmd-${active}`} />
          <ul className="hits" id="cmd-list" role="listbox">
            {list.map((h, i) => (
              <li key={`${h.kind}-${h.label}-${i}`} id={`cmd-${i}`} role="option" aria-selected={i === active}
                onMouseMove={() => setAt(i)} onClick={() => run(h)}>
                <span className="tag">{h.kind}</span>{h.label}
              </li>
            ))}
          </ul>
          {!list.length && <p className="muted">No matches.</p>}
        </Modal>
      )}
    </>
  );
}
