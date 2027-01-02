import Link from "next/link";
import { groups, type Release } from "@/lib/releases";
import type { loadWork } from "@/lib/work";

type Work = Awaited<ReturnType<typeof loadWork>>;

// Now, Next and Later, then the changelog. Without "base" nothing links into the app.
export default function RoadmapView({ work, releases, activeSprint, base }: {
  work: Work; releases: Release[]; activeSprint?: number; base?: string;
}) {
  const open = work.filter((f) => f.status !== "Done");
  const now = open.filter((f) => f.status !== "To do" || (activeSprint && f.sprint_id === activeSprint));
  const next = open.filter((f) => !now.includes(f) && (f.sprint_id || f.milestone_id || f.release_id));
  const later = open.filter((f) => !now.includes(f) && !next.includes(f));
  const published = releases.filter((r) => r.released_on)
    .sort((a, b) => b.released_on!.localeCompare(a.released_on!));
  return (
    <>
      <div className="grid roadmap">
        {([["Now", "Being worked on", now], ["Next", "Planned", next], ["Later", "Under consideration", later]] as const)
          .map(([name, hint, list]) => (
            <section className="panel" key={name}>
              <h2>{name}<span className="count">{list.length}</span></h2>
              <p className="muted">{hint}</p>
              <ul className="rows">
                {list.map((f) => (
                  <li key={f.num}>
                    {base ? <Link className="who" href={`${base}/features/${f.num}`}>{f.title}</Link> : <span className="who">{f.title}</span>}
                  </li>
                ))}
              </ul>
            </section>
          ))}
      </div>
      <h2>Changelog</h2>
      {!published.length && <p className="muted empty">Nothing released yet.</p>}
      {published.map((r) => (
        <section className="panel" key={r.id}>
          <h2>{r.version}{r.title && ` · ${r.title}`}</h2>
          <p className="muted">{r.released_on}</p>
          {r.notes && <p className="pre">{r.notes}</p>}
          {groups(work.filter((f) => f.release_id === r.id)).map(([heading, list]) => (
            <div key={heading}>
              <p className="eyebrow">{heading}</p>
              <ul>{list.map((f) => <li key={f.num}>{f.title}</li>)}</ul>
            </div>
          ))}
        </section>
      ))}
    </>
  );
}
