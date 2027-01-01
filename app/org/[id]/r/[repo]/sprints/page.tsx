import SubmitButton from "@/app/submit-button";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import ConfirmButton from "@/app/confirm-button";
import DateField from "@/app/date-field";
import { adminDb, userDb } from "@/lib/db";
import { dateIn } from "@/lib/feature-status";
import { hasRole } from "@/lib/roles";
import { loadWork } from "@/lib/work";

async function allow(orgId: string) {
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
}

function back(orgId: string, repo: string, message?: string): never {
  revalidatePath(`/org/${orgId}/r/${repo}`, "layout");
  redirect(`/org/${orgId}/r/${repo}/sprints${message ? `?m=${encodeURIComponent(message)}` : ""}`);
}

async function createSprint(orgId: string, repo: string, form: FormData) {
  "use server";
  await allow(orgId);
  const start = String(form.get("start"));
  const finish = String(form.get("finish"));
  if (!start || !finish || finish < start) back(orgId, repo, "Pick a start date and an end date on or after it.");
  const db = adminDb();
  const { data: linked } = await db.from("repositories").select("github_id")
    .eq("org_id", orgId).eq("github_id", repo).maybeSingle();
  if (!linked) throw new Error("Repository not connected");
  const { error } = await db.from("sprints").insert({
    org_id: orgId, github_id: linked.github_id, start, finish,
    name: String(form.get("name")).trim(), goal: String(form.get("goal")).trim(),
  });
  if (error) throw new Error(error.message);
  back(orgId, repo);
}

async function startSprint(orgId: string, repo: string, sprint: number) {
  "use server";
  await allow(orgId);
  const { error } = await adminDb().from("sprints").update({ state: "active" })
    .eq("org_id", orgId).eq("github_id", repo).eq("id", sprint).eq("state", "planned");
  // 23505: the one-active-sprint index refused it.
  if (error?.code === "23505") back(orgId, repo, "Complete the active sprint first.");
  if (error) throw new Error(error.message);
  back(orgId, repo);
}

// Records the result, then returns unfinished items to the backlog.
async function completeSprint(orgId: string, repo: string, sprint: number) {
  "use server";
  await allow(orgId);
  const items = (await loadWork(orgId, repo)).filter((f) => f.sprint_id === sprint);
  const done = items.filter((f) => f.status === "Done");
  const sum = (list: typeof items) => list.reduce((a, f) => a + (f.points ?? 0), 0);
  const db = adminDb();
  const { data, error } = await db.from("sprints").update({
    state: "closed", total_items: items.length, done_items: done.length,
    total_points: sum(items), done_points: sum(done),
  }).eq("org_id", orgId).eq("github_id", repo).eq("id", sprint).eq("state", "active").select("id");
  if (error) throw new Error(error.message);
  const open = items.filter((f) => f.status !== "Done").map((f) => f.num);
  if (data.length && open.length) {
    const { error: e } = await db.from("features").update({ sprint_id: null }).eq("org_id", orgId).in("num", open);
    if (e) throw new Error(e.message);
  }
  back(orgId, repo, `Sprint completed. ${open.length} unfinished item(s) moved to the backlog.`);
}

async function deleteSprint(orgId: string, repo: string, sprint: number) {
  "use server";
  await allow(orgId);
  const { error } = await adminDb().from("sprints").delete()
    .eq("org_id", orgId).eq("github_id", repo).eq("id", sprint);
  if (error) throw new Error(error.message);
  back(orgId, repo);
}

type Props = { params: Promise<{ id: string; repo: string }>; searchParams: Promise<{ m?: string }> };

export default async function Sprints({ params, searchParams }: Props) {
  const { id, repo } = await params;
  const { m } = await searchParams;
  const db = await userDb();
  const [{ ok }, sprints, work] = await Promise.all([
    hasRole(id, ["admin", "pm"]),
    db.from("sprints").select().eq("org_id", id).eq("github_id", repo).order("start", { ascending: false }),
    loadWork(id, repo),
  ]);
  if (sprints.error) throw new Error(sprints.error.message);
  const order = { active: 0, planned: 1, closed: 2 };
  const list = [...(sprints.data ?? [])].sort((a, b) => order[a.state as keyof typeof order] - order[b.state as keyof typeof order]);
  const today = dateIn(new Date());
  const inTwoWeeks = dateIn(Date.now() + 13 * 86400000);
  const backlog = work.filter((f) => !f.sprint_id && f.status !== "Done").length;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Sprints</h1>
          <p className="muted">{backlog} open item(s) in the backlog. Add items to a sprint from their Details panel.</p>
        </div>
      </header>
      {m && <p className="notice" role="status">{m}</p>}
      {ok && (
        <details className="panel create">
          <summary>New sprint</summary>
          <form action={createSprint.bind(null, id, repo)} className="form-grid">
            <label className="field wide"><span>Sprint name</span>
              <input name="name" maxLength={60} placeholder={`Sprint ${list.length + 1}`} defaultValue={`Sprint ${list.length + 1}`} required />
            </label>
            <DateField name="start" label="Start date" defaultValue={today} />
            <DateField name="finish" label="End date" defaultValue={inTwoWeeks} />
            <label className="field full"><span>Goal</span>
              <input name="goal" maxLength={200} placeholder="What should be true when it ends?" />
            </label>
            <div className="full"><SubmitButton>Create sprint</SubmitButton></div>
          </form>
        </details>
      )}
      {!list.length && <p className="muted empty">No sprints yet.</p>}
      {list.map((s) => {
        const items = work.filter((f) => f.sprint_id === s.id);
        const closed = s.state === "closed";
        const total = closed ? s.total_items : items.length;
        const done = closed ? s.done_items : items.filter((f) => f.status === "Done").length;
        return (
          <section className="panel" key={s.id}>
            <div className="row">
              <h2 className="who">{s.name} <span className={`tag state-${s.state}`}>{s.state}</span></h2>
              <span className="muted">{s.start} to {s.finish}</span>
              {ok && s.state === "planned" && <form action={startSprint.bind(null, id, repo, s.id)}><SubmitButton>Start sprint</SubmitButton></form>}
              {ok && s.state === "active" && (
                <form action={completeSprint.bind(null, id, repo, s.id)}>
                  <ConfirmButton danger={false} message={`Complete ${s.name}? Unfinished items return to the backlog.`}>Complete sprint</ConfirmButton>
                </form>
              )}
              {ok && s.state === "planned" && (
                <form action={deleteSprint.bind(null, id, repo, s.id)}>
                  <ConfirmButton message={`Delete ${s.name}? Its items return to the backlog.`}>Delete</ConfirmButton>
                </form>
              )}
            </div>
            {s.goal && <p className="muted">{s.goal}</p>}
            <progress max={total || 1} value={done} aria-label={`${s.name} progress`} />
            <p className="muted">{done} of {total} items done{closed && ` · ${s.done_points} of ${s.total_points} points`}</p>
            <ul className="rows">
              {items.map((f) => (
                <li key={f.num}>
                  <Link className="tag ref" href={`/org/${id}/r/${repo}/features/${f.num}`}>{f.ref}</Link>
                  <span className="who">{f.title}</span>
                  <span className="muted">{f.points != null && `${f.points} pts · `}{f.status}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}
