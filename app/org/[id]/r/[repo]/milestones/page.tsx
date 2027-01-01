import SubmitButton from "@/app/submit-button";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import ConfirmButton from "@/app/confirm-button";
import DateField from "@/app/date-field";
import { adminDb, userDb } from "@/lib/db";
import { dateIn, featureStatus } from "@/lib/feature-status";
import { hasRole } from "@/lib/roles";

async function createMilestone(orgId: string, repo: string, form: FormData) {
  "use server";
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
  const db = adminDb();
  const { data: linked } = await db.from("repositories").select("github_id")
    .eq("org_id", orgId).eq("github_id", repo).maybeSingle();
  if (!linked) throw new Error("Repository not connected");
  const { error } = await db.from("milestones").insert({
    org_id: orgId, github_id: linked.github_id,
    title: String(form.get("title")).trim(), due: String(form.get("due")) || null,
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}`, "layout");
}

async function deleteMilestone(orgId: string, repo: string, milestone: number) {
  "use server";
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
  const { error } = await adminDb().from("milestones").delete()
    .eq("org_id", orgId).eq("id", milestone);
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}`, "layout");
}

export default async function Milestones({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const [{ ok }, milestones, features, prs, commits] = await Promise.all([
    hasRole(id, ["admin", "pm"]),
    db.from("milestones").select().eq("org_id", id).eq("github_id", repo).order("due").order("id"),
    db.from("features").select().eq("org_id", id).eq("github_id", repo).order("num"),
    db.from("pull_requests").select("feature_ref, state").eq("org_id", id).eq("github_id", repo),
    db.from("commits").select("feature_ref").eq("org_id", id).eq("github_id", repo)
      .order("committed_at", { ascending: false }).limit(1000),
  ]);
  if (milestones.error) throw new Error(milestones.error.message);
  const today = dateIn(new Date());
  const status = (f: { num: number; rework: boolean; done: boolean }) => featureStatus(
    f,
    (prs.data ?? []).filter((p) => p.feature_ref === `F-${f.num}`).map((p) => p.state),
    !!commits.data?.some((c) => c.feature_ref === `F-${f.num}`),
  );

  return (
    <>
      <h1>Milestones</h1>
      {ok && (
        <form action={createMilestone.bind(null, id, repo)} className="panel toolbar">
          <label className="field grow"><span>Milestone name</span>
            <input name="title" placeholder="Beta launch" maxLength={80} required />
          </label>
          <DateField name="due" label="Due date" />
          <SubmitButton>Add milestone</SubmitButton>
        </form>
      )}
      {!milestones.data?.length && (
        <p className="muted empty">No milestones yet. Add one, then pick it on each feature&apos;s page.</p>
      )}
      <ul className="list">
        {milestones.data?.map((m) => {
          const items = (features.data ?? []).filter((f) => f.milestone_id === m.id)
            .map((f) => ({ ...f, status: status(f) }));
          const finished = items.filter((f) => f.status === "Done").length;
          const complete = items.length > 0 && finished === items.length;
          return (
            <li key={m.id}>
              <div className="row">
                <strong className="who">{m.title}</strong>
                <span className="muted">{m.due ? `due ${m.due}` : "no due date"}</span>
                {complete && <span className="tag">Complete</span>}
                {!complete && m.due && m.due < today && <span className="warn">Overdue</span>}
                {ok && (
                  <form action={deleteMilestone.bind(null, id, repo, m.id)}>
                    <ConfirmButton message={`Delete "${m.title}"? Its features are kept.`}>Delete</ConfirmButton>
                  </form>
                )}
              </div>
              <progress max={items.length || 1} value={finished} aria-label={`${m.title} progress`} />
              <div className="muted">{finished} of {items.length} features done</div>
              {items.map((f) => (
                <div key={f.num}>
                  <Link className="tag ref" href={`/org/${id}/r/${repo}/features/${f.num}`}>F-{f.num}</Link>
                  {f.title} <span className="muted">({f.status})</span>
                </div>
              ))}
            </li>
          );
        })}
      </ul>
    </>
  );
}
