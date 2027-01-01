import { userDb } from "@/lib/db";
import { dateIn } from "@/lib/feature-status";
import { loadWork, statuses, types } from "@/lib/work";

// Horizontal bars with the value written beside each one.
function Bars({ title, rows, empty }: { title: string; rows: { name: string; value: number }[]; empty: string }) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="panel">
      <h2>{title}</h2>
      {!rows.length && <p className="muted">{empty}</p>}
      {rows.map((r) => (
        <div className="hbar" key={r.name}>
          <span title={r.name}>{r.name}</span>
          <div><i style={{ width: `${(r.value / max) * 100}%` }} /></div>
          <b>{r.value}</b>
        </div>
      ))}
    </section>
  );
}

export default async function Reports({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const [work, sprints] = await Promise.all([
    loadWork(id, repo),
    (await userDb()).from("sprints").select().eq("org_id", id).eq("github_id", repo).order("start"),
  ]);
  const open = work.filter((f) => f.status !== "Done");
  const count = (list: typeof work, name: (f: (typeof work)[number]) => string) =>
    Object.entries(list.reduce<Record<string, number>>((a, f) => ({ ...a, [name(f)]: (a[name(f)] ?? 0) + 1 }), {}))
      .map(([name, value]) => ({ name, value })).sort((a, b) => b.value - a.value);

  // Burndown of the active sprint, in points, or in items when nothing is estimated.
  const active = sprints.data?.find((s) => s.state === "active");
  const items = work.filter((f) => f.sprint_id === active?.id);
  const byPoints = items.some((f) => f.points);
  const weight = (f: (typeof work)[number]) => (byPoints ? f.points ?? 0 : 1);
  const total = items.reduce((a, f) => a + weight(f), 0);
  const dates: string[] = [];
  if (active) {
    for (let t = Date.parse(active.start); t <= Date.parse(active.finish) && dates.length < 100; t += 86400000) {
      dates.push(new Date(t).toISOString().slice(0, 10));
    }
  }
  const today = dateIn(new Date());
  const left = dates.filter((d) => d <= today)
    .map((d) => total - items.reduce((a, f) => a + (f.finished && f.finished <= d ? weight(f) : 0), 0));
  // Chart area: x 40 to 590, y 10 to 170. The line starts at the full amount.
  const x = (i: number) => 40 + (i / Math.max(1, dates.length)) * 550;
  const y = (v: number) => 170 - (v / Math.max(1, total)) * 160;
  const short = (d: string) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const closed = (sprints.data ?? []).filter((s) => s.state === "closed").slice(-8);
  const pointsUsed = closed.some((s) => s.total_points);

  return (
    <>
      <header className="page-head"><div><h1>Reports</h1><p className="muted">How work is moving in this repository.</p></div></header>
      <div className="stats">
        {[["Open items", open.length], ["Done", work.length - open.length],
          ["Overdue", work.filter((f) => f.overdue).length], ["Blocked", open.filter((f) => f.blockers.length).length]]
          .map(([name, value]) => (
            <div className="panel" key={name}><span>{name}</span><b>{value}</b></div>
          ))}
      </div>

      <section className="panel">
        <h2>Sprint burndown{active && <span className="count">{active.name}</span>}</h2>
        {!active || !total ? <p className="muted">Start a sprint with work items in it to see its burndown.</p> : (
          <>
            <svg className="burn" viewBox="0 0 600 196" role="img"
              aria-label={`${left.at(-1) ?? total} of ${total} ${byPoints ? "points" : "items"} remaining`}>
              {[0, 0.5, 1].map((p) => (
                <g key={p}>
                  <line x1={40} x2={590} y1={y(total * p)} y2={y(total * p)} />
                  <text x={32} y={y(total * p) + 4} textAnchor="end">{Math.round(total * p)}</text>
                </g>
              ))}
              <text x={40} y={190}>{short(active.start)}</text>
              <text x={590} y={190} textAnchor="end">{short(active.finish)}</text>
              <polyline className="ideal" points={`${x(0)},${y(total)} ${x(dates.length)},${y(0)}`} />
              <polyline className="actual" points={[total, ...left].map((v, i) => `${x(i)},${y(v)}`).join(" ")} />
            </svg>
            <p className="muted">Solid line: {byPoints ? "points" : "items"} remaining. Dashed line: steady pace.</p>
          </>
        )}
      </section>

      <div className="two">
        <Bars title="By status" rows={statuses.map((s) => ({ name: s, value: work.filter((f) => f.status === s).length }))} empty="" />
        <Bars title="By type" rows={count(work, (f) => types[f.type as keyof typeof types])} empty="No work items yet." />
        <Bars title="Open items by owner" rows={count(open, (f) => f.owner?.split("@")[0] ?? "No owner")} empty="Nothing open." />
        <Bars title={`Velocity (${pointsUsed ? "points" : "items"} per sprint)`}
          rows={closed.map((s) => ({ name: s.name, value: pointsUsed ? s.done_points : s.done_items }))}
          empty="Appears after you complete a sprint." />
      </div>
    </>
  );
}
