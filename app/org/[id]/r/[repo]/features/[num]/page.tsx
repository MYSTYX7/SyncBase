import TimeAgo from "@/app/time-ago";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminDb, userDb } from "@/lib/db";
import { after } from "next/server";
import { alertTeam } from "@/lib/mail";
import ConfirmButton from "@/app/confirm-button";
import { hasRole } from "@/lib/roles";
import { createComment, createIssue, repoToken } from "@/lib/github";

const writers = ["admin", "pm", "engineer"];

// Posts to the feature's GitHub issue, creating the issue on the first comment.
async function sendToGitHub(orgId: string, num: number, text: string) {
  const db = adminDb();
  const { data: f } = await db.from("features").select().eq("org_id", orgId).eq("num", num).single();
  const { data: r } = await db.from("repositories").select()
    .eq("org_id", orgId).eq("github_id", f.github_id).single();
  const token = await repoToken(r.installation_id, r.github_id);
  let issue = f.issue_number;
  if (!issue) {
    issue = (await createIssue(token, r.full_name, `F-${num}: ${f.title}`, f.description)).number;
    const { error } = await db.from("features").update({ issue_number: issue })
      .eq("org_id", orgId).eq("num", num);
    if (error) throw new Error(error.message);
  }
  await createComment(token, r.full_name, issue, text);
}

async function toggleDone(orgId: string, repo: string, num: number, done: boolean) {
  "use server";
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
  const { error } = await adminDb().from("features").update(done ? { done, rework: false, done_at: new Date().toISOString() } : { done, done_at: null })
    .eq("org_id", orgId).eq("num", num);
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}/features`, "layout");
}

async function savePlan(orgId: string, repo: string, num: number, form: FormData) {
  "use server";
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
  const milestone = Number(form.get("milestone")) || null;
  if (milestone) {
    const { data } = await adminDb().from("milestones").select("id")
      .eq("org_id", orgId).eq("github_id", repo).eq("id", milestone).maybeSingle();
    if (!data) throw new Error("Unknown milestone");
  }
  const { error } = await adminDb().from("features").update({
    milestone_id: milestone,
    title: String(form.get("title")).trim(),
    description: String(form.get("description")).trim(),
    priority: String(form.get("priority")),
    owner: String(form.get("owner")) || null,
    due: String(form.get("due")) || null,
    start: String(form.get("start")) || null,
  }).eq("org_id", orgId).eq("num", num);
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}/features`, "layout");
}

// Only untouched ("To do") features can be deleted.
async function deleteFeature(orgId: string, repo: string, num: number) {
  "use server";
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
  const db = adminDb();
  const { data: f } = await db.from("features").select("done, rework")
    .eq("org_id", orgId).eq("github_id", repo).eq("num", num).single();
  const linked = await Promise.all(["commits", "pull_requests"].map((t) =>
    db.from(t).select("*", { count: "exact", head: true })
      .eq("org_id", orgId).eq("github_id", repo).eq("feature_ref", `F-${num}`)));
  if (!f || f.done || f.rework || linked.some((r) => r.error || r.count)) {
    throw new Error("Only features in To do can be deleted");
  }
  const { error } = await db.from("features").delete().eq("org_id", orgId).eq("num", num);
  if (error) throw new Error(error.message);
  await db.from("events").delete().eq("org_id", orgId).eq("feature_num", num);
  revalidatePath(`/org/${orgId}/r/${repo}/features`);
  redirect(`/org/${orgId}/r/${repo}/features`);
}

async function addComment(orgId: string, repo: string, num: number, form: FormData) {
  "use server";
  const { user, ok } = await hasRole(orgId, writers);
  if (!ok) throw new Error("Viewers cannot comment");
  let body = String(form.get("body")).trim();
  const rework = form.get("intent") === "rework";
  if (rework) {
    if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
    body = `Changes requested: ${body}`.slice(0, 4000);
    const { error: e } = await adminDb().from("features").update({ rework: true, done: false })
      .eq("org_id", orgId).eq("num", num);
    if (e) throw new Error(e.message);
    await adminDb().from("events").insert({
      org_id: orgId, github_id: Number(repo), key: `rework-${Date.now()}`, feature_num: num,
      actor: user.email,
      message: `${user.email?.split("@")[0]} requested changes`,
    });
  }
  const { error } = await adminDb().from("comments").insert({
    org_id: orgId, feature_num: num, author: user.email, body,
  });
  if (error) throw new Error(error.message);
  // Change requests add their own update above.
  if (!rework) {
    await adminDb().from("events").insert({
      org_id: orgId, github_id: Number(repo), key: `note-${Date.now()}`, feature_num: num,
      actor: user.email,
      message: `${user.email?.split("@")[0]} commented: ${body.slice(0, 120)}`,
    });
  }
  // Sent after the page has responded, so commenting stays quick.
  after(() => alertTeam({
    orgId, repo, num, actor: user.email, rework,
    message: `${user.email?.split("@")[0]} ${rework ? "requested changes" : "commented"}: ${
      body.replace(/^Changes requested: /, "").slice(0, 500)}`,
  }));
  const path = `/org/${orgId}/r/${repo}/features/${num}`;
  let failed = false;
  try {
    // Only the name part of the email: the repository may be public.
    await sendToGitHub(orgId, num, `**${user.email?.split("@")[0]}** (via BuildWise):\n\n${body}`);
  } catch (e) {
    console.error(e);
    failed = true;
  }
  revalidatePath(path);
  redirect(failed ? `${path}?m=Comment saved here, but not sent to GitHub. Check the terminal.` : path);
}

type Props = {
  params: Promise<{ id: string; repo: string; num: string }>; searchParams: Promise<{ m?: string }>;
};

export default async function Feature({ params, searchParams }: Props) {
  const { id, repo, num } = await params;
  const { m } = await searchParams;
  const n = Number(num);
  if (!Number.isInteger(n)) notFound();
  const db = await userDb();
  const { data: f } = await db.from("features").select().eq("org_id", id).eq("num", n).eq("github_id", repo).maybeSingle();
  if (!f) notFound();
  const ref = `F-${n}`;
  const { data: members } = await db.from("memberships").select("email").eq("org_id", id);
  const { data: milestones } = await db.from("milestones").select().eq("org_id", id).eq("github_id", repo).order("id");
  const [{ ok }, { ok: canClose }, prs, commits, comments] = await Promise.all([
    hasRole(id, writers),
    hasRole(id, ["admin", "pm"]),
    db.from("pull_requests").select().eq("org_id", id).eq("github_id", repo).eq("feature_ref", ref),
    db.from("commits").select().eq("org_id", id).eq("github_id", repo).eq("feature_ref", ref)
      .order("committed_at", { ascending: false }).limit(30),
    db.from("comments").select().eq("org_id", id).eq("feature_num", n).order("created_at"),
  ]);

  const isTodo = !f.done && !f.rework && !prs.data?.length && !commits.data?.length;

  return (
    <>
      <h1><span className="tag ref">{ref}</span>{f.title}</h1>
      <p>{f.description}</p>
      <p>{m}</p>
      {f.rework && <p className="warn">Changes requested. Waiting for an updated pull request.</p>}
      {canClose && (
        <form action={savePlan.bind(null, id, repo, n)} className="card"
          key={[f.title, f.description, f.priority, f.owner, f.start, f.due, f.milestone_id].join("|")}>
          <input name="title" defaultValue={f.title} maxLength={120} required />{" "}
          <select name="priority" defaultValue={f.priority}>
            <option value="low">Low</option>
            <option value="medium">Medium</option>
            <option value="high">High</option>
          </select>{" "}
          <select name="owner" defaultValue={f.owner ?? ""}>
            <option value="">No owner</option>
            {members?.map((x) => <option key={x.email}>{x.email}</option>)}
          </select>{" "}
          <select name="milestone" defaultValue={f.milestone_id ?? ""} aria-label="Milestone">
            <option value="">No milestone</option>
            {milestones?.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
          </select>{" "}
          <label className="inline">Start <input name="start" type="date" defaultValue={f.start ?? ""} /></label>{" "}
          <label className="inline">Due <input name="due" type="date" defaultValue={f.due ?? ""} /></label>
          <textarea name="description" rows={2} defaultValue={f.description} placeholder="What should it do?" />
          <button>Save</button>
        </form>
      )}
      {canClose && (
        <form action={toggleDone.bind(null, id, repo, n, !f.done)}>
          <button className="ghost">{f.done ? "Undo mark as done" : "Mark as done"}</button>
        </form>
      )}
      <p className="muted">Engineers: put {ref} in the branch name or commit message.</p>

      {canClose && isTodo && (
        <form action={deleteFeature.bind(null, id, repo, n)}>
          <ConfirmButton message={`Delete ${ref} and its discussion? This cannot be undone.`}>
            Delete feature
          </ConfirmButton>
        </form>
      )}

      <h2>Pull requests</h2>
      <ul className="list">
        {prs.data?.map((p) => (
          <li key={`${p.github_id}-${p.number}`}>
            <span className="tag">{p.state}</span>{p.title}
            <div className="muted">{p.summary}</div>
          </li>
        ))}
      </ul>

      <h2>Commits</h2>
      <ul className="list">
        {commits.data?.map((c) => (
          <li key={c.github_id + c.sha}>
            {c.message.split("\n")[0]} <span className="muted">({c.author})</span>
          </li>
        ))}
      </ul>

      <h2>Discussion</h2>
      <p className="muted">Comments are also posted to GitHub.</p>
      <ul className="list">
        {comments.data?.map((c) => (
          <li key={c.id}>
            <b>{c.author}</b>{" "}
            <span className="muted">
              <TimeAgo date={c.created_at} />
            </span>
            <div style={{ whiteSpace: "pre-wrap" }}>{c.body}</div>
          </li>
        ))}
      </ul>
      {ok && (
        <form action={addComment.bind(null, id, repo, n)}>
          <textarea name="body" rows={3} maxLength={4000} placeholder="Share feedback or suggest a change" required />
          <button>Comment</button>{" "}
          {canClose && <button className="ghost" name="intent" value="rework">Request changes</button>}
        </form>
      )}
    </>
  );
}
