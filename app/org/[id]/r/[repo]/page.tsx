import TimeAgo from "@/app/time-ago";
import { userDb } from "@/lib/db";

const TZ = "Asia/Kolkata";
const dayKey = (d: Date) => d.toLocaleDateString("en-CA", { timeZone: TZ });

export default async function Home({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const count = (table: string) =>
    db.from(table).select("*", { count: "exact", head: true }).eq("org_id", id).eq("github_id", repo);

  // 12 whole weeks ending today, starting on a Sunday.
  const today = new Date(dayKey(new Date()) + "T12:00:00Z");
  const length = 77 + today.getUTCDay() + 1;
  const days = Array.from({ length }, (_, i) =>
    new Date(today.getTime() - (length - 1 - i) * 86400000).toISOString().slice(0, 10));

  const [commits, open, recent, latest] = await Promise.all([
    count("commits"),
    count("pull_requests").eq("state", "open"),
    db.from("commits").select().eq("org_id", id).eq("github_id", repo).gte("committed_at", days[0])
      .order("committed_at", { ascending: false }).limit(1000),
    db.from("commits").select().eq("org_id", id).eq("github_id", repo)
      .order("committed_at", { ascending: false }).limit(30),
  ]);

  const perDay: Record<string, number> = {};
  for (const c of recent.data ?? []) {
    const k = dayKey(new Date(c.committed_at));
    perDay[k] = (perDay[k] ?? 0) + 1;
  }

  return (
    <>
      <h1>Overview</h1>
      <div className="grid">
        <div className="card"><span className="big">{commits.count ?? 0}</span>Commits</div>
        <div className="card"><span className="big">{open.count ?? 0}</span>Open pull requests</div>
      </div>

      <h2>Commit calendar</h2>
      <div className="card cal">
        {days.map((d) => {
          const n = perDay[d] ?? 0;
          return <i key={d} title={`${d}: ${n} commits`} className={n > 5 ? "l3" : n > 2 ? "l2" : n ? "l1" : ""} />;
        })}
      </div>

      <h2>Recent activity</h2>
      {!latest.data?.length && <p className="muted empty">No commits received yet.</p>}
      <ul className="list">
        {latest.data?.map((c) => (
          <li key={c.github_id + c.sha}>
            <span className="tag ref">{c.feature_ref ?? "Unlinked"}</span>
            {c.message.split("\n")[0]}
            <div className="muted">
              {c.author} on {c.branch}, <TimeAgo date={c.committed_at} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
