import Link from "next/link";
import { userDb } from "@/lib/db";
import { dateIn, featureStatus } from "@/lib/feature-status";

// Days since 1970 for a yyyy-mm-dd date, so bars can be placed with plain arithmetic.
const day = (date: string) => Date.parse(date) / 86400000;
const label = (n: number) =>
  new Date(n * 86400000).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });

export default async function Timeline({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const [features, prs, commits, milestones] = await Promise.all([
    db.from("features").select().eq("org_id", id).eq("github_id", repo),
    db.from("pull_requests").select("feature_ref, state").eq("org_id", id).eq("github_id", repo),
    db.from("commits").select("feature_ref, committed_at").eq("org_id", id).eq("github_id", repo)
      .order("committed_at", { ascending: false }).limit(1000),
    db.from("milestones").select().eq("org_id", id).eq("github_id", repo).not("due", "is", null),
  ]);
  if (features.error) throw new Error(features.error.message);

  const today = day(dateIn(new Date()));
  const rows = (features.data ?? []).map((f) => {
    const ref = `F-${f.num}`;
    const states = (prs.data ?? []).filter((p) => p.feature_ref === ref).map((p) => p.state);
    const days = (commits.data ?? []).filter((c) => c.feature_ref === ref)
      .map((c) => day(dateIn(c.committed_at)));
    const status = featureStatus(f, states, days.length > 0);
    const start = f.start ? day(f.start) : Math.min(day(dateIn(f.created_at)), ...days);
    // Finished work ends when it was closed (or at its last commit); open work runs to today.
    const finished = f.done && f.done_at ? day(dateIn(f.done_at)) : days.length ? Math.max(...days) : start;
    const end = Math.max(start, status === "Done" ? finished : today);
    const due = f.due ? day(f.due) : null;
    const late = due !== null && (status === "Done" ? end > due : today > due);
    return { num: f.num, title: f.title, ref, status, start, end, due, late, days: [...new Set(days)] };
  }).sort((a, b) => a.start - b.start || a.num - b.num);

  if (!rows.length) {
    return (
      <>
        <h1>Timeline</h1>
        <p className="muted empty">No features yet. Add one on the Features page and it will show here.</p>
      </>
    );
  }

  const goals = (milestones.data ?? []).map((m) => ({ id: m.id, title: m.title, on: day(m.due) }));
  const from = Math.min(today, ...goals.map((g) => g.on), ...rows.map((r) => r.start)) - 2;
  const to = Math.max(from + 28, today + 3, ...goals.map((g) => g.on + 10), ...rows.map((r) => Math.max(r.end, r.due ?? 0, r.start) + 3));
  const span = to - from;
  const at = (n: number) => `${((n - from) / span) * 100}%`;
  const width = (a: number, b: number) => `${((b - a + 1) / span) * 100}%`;
  // Weekly marks, spaced further apart on long projects. Day 4 (5 Jan 1970) was a Monday.
  const step = 7 * Math.max(1, Math.ceil(span / 100));
  const marks: number[] = [];
  for (let n = from + ((((4 - from) % 7) + 7) % 7); n < to; n += step) marks.push(n);

  return (
    <>
      <h1>Timeline</h1>
      <p className="muted legend">
        <span><i className="bar" /> Work so far</span>
        <span><i className="plan" /> Planned until due date</span>
        <span><i className="bar late" /> Late</span>
        <span><i className="dot" /> Commits</span>
      </p>
      <div className="gantt">
        <div style={{ minWidth: 220 + span * 14 }}>
          <div className="gantt-row head">
            <div className="name">Feature</div>
            <div className="track">
              {marks.map((n) => <span key={n} style={{ left: at(n) }}>{label(n)}</span>)}
            </div>
          </div>
          {goals.length > 0 && (
            <div className="gantt-row">
              <div className="name"><strong>Milestones</strong></div>
              <div className="track">
                {marks.map((n) => <i key={n} className="grid-line" style={{ left: at(n) }} />)}
                <i className="now" style={{ left: at(today + 0.5) }} />
                {goals.map((g) => (
                  <span className="goal" key={g.id} style={{ left: at(g.on + 0.5) }} title={`${g.title}, due ${label(g.on)}`}>
                    {g.title}
                  </span>
                ))}
              </div>
            </div>
          )}
          {rows.map((r) => (
            <div className="gantt-row" key={r.num}>
              <div className="name">
                <Link href={`/org/${id}/r/${repo}/features/${r.num}`}>
                  <span className="tag ref">{r.ref}</span>{r.title}
                </Link>
                <span className="muted">{r.status}</span>
              </div>
              <div className="track" title={`${label(r.start)} to ${r.status === "Done" ? label(r.end) : "today"}${r.due !== null ? `, due ${label(r.due)}` : ""}`}>
                {marks.map((n) => <i key={n} className="grid-line" style={{ left: at(n) }} />)}
                <i className="now" style={{ left: at(today + 0.5) }} />
                {r.due !== null && r.status !== "Done" && r.due >= r.start && (
                  <i className="plan" style={{ left: at(r.start), width: width(r.start, r.due) }} />
                )}
                {r.start <= today && (r.status !== "To do") && (
                  <i className={`bar${r.late ? " late" : ""}${r.status === "Done" ? " done" : ""}`}
                    style={{ left: at(r.start), width: width(r.start, r.end) }} />
                )}
                {r.days.map((n) => <i key={n} className="dot" style={{ left: at(n + 0.5) }} />)}
                {r.due !== null && <i className={`due${r.late ? " late" : ""}`} style={{ left: at(r.due + 1) }} />}
              </div>
            </div>
          ))}
        </div>
      </div>
    </>
  );
}
