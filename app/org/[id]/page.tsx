import Link from "next/link";
import { Suspense } from "react";
import { revalidatePath } from "next/cache";
import TimeAgo from "@/app/time-ago";
import Languages from "./languages";
import { adminDb, requireUser, userDb } from "@/lib/db";
import { getAccount } from "@/lib/account";
import { dateIn, featureStatus } from "@/lib/feature-status";

async function togglePin(orgId: string, repo: number, pinned: boolean) {
  "use server";
  const user = await requireUser();
  // Row level security: only a member can see the repository, so only a member can pin it.
  const { data } = await (await userDb()).from("repositories").select("github_id")
    .eq("org_id", orgId).eq("github_id", repo).maybeSingle();
  if (!data) throw new Error("Unknown repository");
  const row = { user_id: user.id, org_id: orgId, github_id: repo };
  const { error } = pinned
    ? await adminDb().from("pins").delete().match(row)
    : await adminDb().from("pins").upsert(row);
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}`);
}

type Commit = { github_id: number; author: string | null; committed_at: string };
const DAY = 86400000;
const utc = (date: string) => Date.parse(`${date}T00:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const month = (d: string, o: Intl.DateTimeFormatOptions) => new Date(utc(d)).toLocaleDateString("en-GB", { ...o, timeZone: "UTC" });
const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;

// Small bars for the last twelve weeks.
function Spark({ dates }: { dates: string[] }) {
  const weeks = Array<number>(12).fill(0);
  for (const d of dates) {
    const age = Math.floor((Date.now() - Date.parse(d)) / (7 * DAY));
    if (age >= 0 && age < 12) weeks[11 - age]++;
  }
  const max = Math.max(1, ...weeks);
  return <div className="spark" aria-hidden="true">{weeks.map((n, i) => <i key={i} style={{ height: `${8 + (n / max) * 92}%` }} />)}</div>;
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ year?: string; mine?: string }> };

export default async function Home({ params, searchParams }: Props) {
  const { id } = await params;
  const { year: wanted, mine } = await searchParams;
  const user = await requireUser();
  const db = await userDb();
  const thisYear = Number(dateIn(new Date()).slice(0, 4));
  const year = [thisYear, thisYear - 1, thisYear - 2].includes(Number(wanted)) ? Number(wanted) : thisYear;

  // The database returns at most 1000 rows a request, so read the commits in pages.
  async function allCommits() {
    const from = new Date(Math.min(utc(`${year}-01-01`), Date.now() - 90 * DAY) - DAY).toISOString();
    const rows: Commit[] = [];
    for (let page = 0; page < 5; page++) {
      const { data } = await db.from("commits").select("github_id, author, committed_at, feature_ref")
        .eq("org_id", id).gte("committed_at", from).order("committed_at", { ascending: false })
        .range(page * 1000, page * 1000 + 999);
      rows.push(...((data ?? []) as Commit[]));
      if ((data?.length ?? 0) < 1000) break;
    }
    return rows as (Commit & { feature_ref: string | null })[];
  }

  const [github, commits, repos, prs, features, events, pins] = await Promise.all([
    getAccount(user.id),
    allCommits(),
    db.from("repositories").select().eq("org_id", id).order("full_name"),
    db.from("pull_requests").select("github_id, state, feature_ref").eq("org_id", id),
    db.from("features").select().eq("org_id", id),
    db.from("events").select().eq("org_id", id).order("created_at", { ascending: false }).limit(500),
    db.from("pins").select("github_id").eq("org_id", id),
  ]);
  const list = repos.data ?? [];
  const repoName = (r: number) => list.find((x) => x.github_id === r)?.full_name ?? "Disconnected repository";
  const connected = (features.data ?? []).filter((f) => list.some((r) => r.github_id === f.github_id));
  const items = connected.map((f) => ({
    ...f,
    status: featureStatus(f,
      (prs.data ?? []).filter((p) => p.github_id === f.github_id && p.feature_ref === `F-${f.num}`).map((p) => p.state),
      commits.some((c) => c.github_id === f.github_id && c.feature_ref === `F-${f.num}`)),
  }));
  const open = items.filter((f) => f.status !== "Done");
  const today = dateIn(new Date());
  const overdue = open.filter((f) => f.due && f.due < today).length;
  const openPrs = (prs.data ?? []).filter((p) => p.state === "open").length;
  const name: string = user.user_metadata?.full_name || github?.name || user.email?.split("@")[0] || "";

  // "Mine" matches the author name stored on each commit with this user's names.
  const names = [github?.login, github?.name, user.user_metadata?.full_name].filter(Boolean).map((n) => String(n).toLowerCase());
  const shown = mine ? commits.filter((c) => names.includes((c.author ?? "").toLowerCase())) : commits;
  const perDay: Record<string, number> = {};
  for (const c of shown) {
    const d = dateIn(c.committed_at);
    perDay[d] = (perDay[d] ?? 0) + 1;
  }

  // Calendar for the chosen year, in weeks that start on Monday.
  const first = utc(`${year}-01-01`);
  const start = first - ((new Date(first).getUTCDay() + 6) % 7) * DAY;
  const days: string[] = [];
  for (let t = start; t <= utc(`${year}-12-31`); t += DAY) days.push(iso(t));
  const weeks = Math.ceil(days.length / 7);
  const inYear = Object.entries(perDay).filter(([d]) => d.startsWith(`${year}-`));
  const yearTotal = inYear.reduce((a, [, n]) => a + n, 0);
  const max = Math.max(1, ...inYear.map(([, n]) => n));
  let streak = 0;
  for (let t = utc(today) - (perDay[today] ? 0 : DAY); perDay[iso(t)]; t -= DAY) streak++;

  // Activity of the three most recent months that had any.
  type Month = { commits: Record<number, number>; prs: string[]; created: number };
  const months: Record<string, Month> = {};
  const bucket = (d: string) => (months[d.slice(0, 7)] ??= { commits: {}, prs: [], created: 0 });
  for (const c of shown) {
    const d = dateIn(c.committed_at);
    if (d.startsWith(`${year}-`)) bucket(d).commits[c.github_id] = (bucket(d).commits[c.github_id] ?? 0) + 1;
  }
  if (!mine) {
    for (const e of events.data ?? []) {
      const d = dateIn(e.created_at);
      if (e.key.startsWith("pr-") && d.startsWith(`${year}-`)) bucket(d).prs.push(e.message);
    }
    for (const f of items) {
      const d = f.created_at ? dateIn(f.created_at) : "";
      if (d.startsWith(`${year}-`)) bucket(d).created++;
    }
  }
  const activity = Object.entries(months).sort((a, b) => b[0].localeCompare(a[0])).slice(0, 3);

  const pinned = list.filter((r) => pins.data?.some((p) => p.github_id === r.github_id));
  const cards = (pinned.length ? pinned : list.slice(0, 4));
  const query = (y: number, m: boolean) => `/org/${id}?year=${y}${m ? "&mine=1" : ""}`;

  return (
    <>
      <p className="eyebrow">Welcome back</p>
      <h1 className="hero">{name}&apos;s workspace</h1>
      <p className="lead">
        {openPrs ? `${plural(openPrs, "pull request")} open` : "No pull requests open"}
        {overdue ? ` and ${plural(overdue, "work item")} overdue.` : " and nothing overdue."}
      </p>

      <div className="stats home-stats">
        <div className="panel"><span>Repositories</span><b>{list.length}</b><small>connected</small></div>
        <div className="panel"><Spark dates={commits.map((c) => c.committed_at)} /><span>Commits</span>
          <b>{commits.filter((c) => Date.now() - Date.parse(c.committed_at) < 30 * DAY).length}</b><small>last 30 days</small></div>
        <div className="panel"><span>Open pull requests</span><b>{openPrs}</b><small>across repositories</small></div>
        <div className="panel"><Spark dates={items.map((f) => f.created_at).filter(Boolean)} /><span>Open work items</span>
          <b>{open.length}</b><small>{overdue ? `${overdue} overdue` : "on schedule"}</small></div>
      </div>

      <div className="split">
        <section className="panel">
          <div className="row">
            <div className="who">
              <h2>{plural(yearTotal, "commit")} in {year}</h2>
              <p className="muted">{mine ? "Your commits" : "Commits by everyone"} in connected repositories.</p>
            </div>
            <div className="streak"><span>Streak</span><b>{streak}d</b></div>
          </div>
          {github && (
            <div className="segmented">
              <Link href={query(year, false)} className={mine ? "" : "active"} scroll={false}>Team</Link>
              <Link href={query(year, true)} className={mine ? "active" : ""} scroll={false}>Mine</Link>
            </div>
          )}
          <div className="heat-wrap">
            <div className="heat">
              <div className="months" style={{ gridTemplateColumns: `repeat(${weeks}, 13px)` }}>
                {days.filter((d) => d.endsWith("-01") && d.startsWith(`${year}-`)).map((d) => (
                  <span key={d} style={{ gridColumn: Math.floor((utc(d) - start) / (7 * DAY)) + 1 }}>{month(d, { month: "short" })}</span>
                ))}
              </div>
              <div className="cal">
                {days.map((d) => {
                  const n = perDay[d] ?? 0;
                  const level = n ? Math.ceil((n / max) * 3) : 0;
                  return <i key={d} className={d.startsWith(`${year}-`) ? `l${level}` : "out"} title={`${plural(n, "commit")} on ${month(d, { day: "numeric", month: "short", year: "numeric" })}`} />;
                })}
              </div>
            </div>
            <div className="years">
              {[thisYear, thisYear - 1, thisYear - 2].map((y) => (
                <Link key={y} href={query(y, !!mine)} className={y === year ? "active" : ""} scroll={false}>{y}</Link>
              ))}
            </div>
          </div>
        </section>
        <section className="panel">
          <h2>Language footprint</h2>
          <Suspense fallback={<p className="muted">Loading…</p>}><Languages repos={list} /></Suspense>
        </section>
      </div>

      <header className="section-head">
        <h2>{pinned.length ? "Pinned repositories" : "Repositories"}</h2>
        <Link href={`/org/${id}/repos`}>All repositories →</Link>
      </header>
      {!list.length && <p className="muted empty">No repositories yet. <Link href={`/org/${id}/repos`}>Connect one</Link>.</p>}
      <div className="repos">
        {cards.map((r) => {
          const isPinned = pinned.includes(r);
          const last = commits.find((c) => c.github_id === r.github_id)?.committed_at;
          return (
            <div className="repo" key={r.github_id}>
              <Link href={`/org/${id}/r/${r.github_id}`}>
                <span className="muted">{r.full_name.split("/")[0]}</span>
                <strong>{r.full_name.split("/")[1]}</strong>
                <span className="muted">
                  {plural((prs.data ?? []).filter((p) => p.github_id === r.github_id && p.state === "open").length, "open pull request")}
                  {" · "}{plural(open.filter((f) => f.github_id === r.github_id).length, "open item")}
                  {last && <> · updated <TimeAgo date={last} /></>}
                </span>
              </Link>
              <form action={togglePin.bind(null, id, r.github_id, isPinned)}>
                <button className={`pin${isPinned ? " on" : ""}`} aria-pressed={isPinned}
                  aria-label={`${isPinned ? "Unpin" : "Pin"} ${r.full_name}`} title={isPinned ? "Unpin" : "Pin to home"}>
                  <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 4h6l-1 6 3 3v2H7v-2l3-3zM12 15v6" /></svg>
                </button>
              </form>
            </div>
          );
        })}
      </div>

      <section className="panel activity">
        <h2>Activity</h2>
        {!activity.length && <p className="muted">Nothing in {year} yet.</p>}
        {activity.map(([key, a]) => {
          const total = Object.values(a.commits).reduce((x, y) => x + y, 0);
          return (
            <div key={key}>
              <h3>{month(`${key}-01`, { month: "long" })} <span className="muted">{key.slice(0, 4)}</span></h3>
              <ul>
                {total > 0 && (
                  <li><details>
                    <summary>{plural(total, "commit")} in {plural(Object.keys(a.commits).length, "repository", "repositories")}</summary>
                    {Object.entries(a.commits).map(([r, n]) => <p className="muted" key={r}>{repoName(Number(r))}: {n}</p>)}
                  </details></li>
                )}
                {a.prs.length > 0 && (
                  <li><details>
                    <summary>{plural(a.prs.length, "pull request update")}</summary>
                    {a.prs.slice(0, 10).map((t, i) => <p className="muted" key={i}>{t}</p>)}
                  </details></li>
                )}
                {a.created > 0 && <li>{plural(a.created, "work item")} created</li>}
              </ul>
            </div>
          );
        })}
      </section>
    </>
  );
}
