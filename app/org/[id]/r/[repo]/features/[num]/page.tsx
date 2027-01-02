import { randomUUID } from "crypto";
import FileField from "@/app/file-field";
import Health from "@/app/health";
import MentionBox from "@/app/mention-box";
import Rich from "@/app/rich";
import { prHealth } from "@/lib/ci";
import { logChange } from "@/lib/history";
import { handle, mentioned, quietMentions } from "@/lib/mentions";
import { pushIssue } from "@/lib/sync";
import SubmitButton from "@/app/submit-button";
import { userToken } from "@/lib/account";
import Link from "next/link";
import DateField from "@/app/date-field";
import { loadWork, priorities, types } from "@/lib/work";
import { addBlocker, addSubtask, removeBlocker, removeSubtask, setSubtask } from "./parts";
import TimeAgo from "@/app/time-ago";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminDb, requireUser, userDb } from "@/lib/db";
import { after } from "next/server";
import { alertTeam } from "@/lib/mail";
import ConfirmButton from "@/app/confirm-button";
import { hasRole } from "@/lib/roles";
import { createComment, createIssue, repoToken } from "@/lib/github";

const writers = ["admin", "pm", "engineer"];

// Posts to the feature's GitHub issue, creating the issue on the first comment.
// Posts under the person's own GitHub account when they connected one, otherwise as the app.
// The hidden marker stops the webhook from importing our own comment as a reply.
async function sendToGitHub(orgId: string, num: number, userId: string, who: string, text: string) {
  const db = adminDb();
  const { data: team } = await db.from("memberships").select("email").eq("org_id", orgId);
  const body = quietMentions(text, team?.map((m) => m.email) ?? []);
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
  const own = await userToken(userId);
  if (own) {
    try {
      await createComment(own, r.full_name, issue, `${body}\n\n<!-- buildwise -->`);
      return;
    } catch (e) {
      console.error(e); // no access to this repository: fall back to the app
    }
  }
  await createComment(token, r.full_name, issue, `**${who}** (via BuildWise):\n\n${body}`);
}

async function toggleDone(orgId: string, repo: string, num: number, done: boolean) {
  "use server";
  const { user, ok } = await hasRole(orgId, ["admin", "pm"]);
  if (!ok) throw new Error("Admins and PMs only");
  const { error } = await adminDb().from("features").update(done ? { done, rework: false, done_at: new Date().toISOString() } : { done, done_at: null })
    .eq("org_id", orgId).eq("num", num);
  if (error) throw new Error(error.message);
  await logChange(orgId, num, user.email, done ? "marked this done" : "reopened this item");
  after(() => pushIssue(orgId, num, ["state"]));
  revalidatePath(`/org/${orgId}/r/${repo}/features`, "layout");
}

async function savePlan(orgId: string, repo: string, num: number, form: FormData) {
  "use server";
  const { user, ok } = await hasRole(orgId, ["admin", "pm"]);
  if (!ok) throw new Error("Admins and PMs only");
  const doc = Number(form.get("doc")) || null;
  if (doc) {
    const { data } = await adminDb().from("docs").select("id")
      .eq("org_id", orgId).eq("github_id", repo).eq("id", doc).maybeSingle();
    if (!data) throw new Error("Unknown spec page");
  }
  const milestone = Number(form.get("milestone")) || null;
  if (milestone) {
    const { data } = await adminDb().from("milestones").select("id")
      .eq("org_id", orgId).eq("github_id", repo).eq("id", milestone).maybeSingle();
    if (!data) throw new Error("Unknown milestone");
  }
  const sprint = Number(form.get("sprint")) || null;
  if (sprint) {
    const { data } = await adminDb().from("sprints").select("id")
      .eq("org_id", orgId).eq("github_id", repo).eq("id", sprint).maybeSingle();
    if (!data) throw new Error("Unknown sprint");
  }
  const release = Number(form.get("release")) || null;
  if (release) {
    const { data } = await adminDb().from("releases").select("id")
      .eq("org_id", orgId).eq("github_id", repo).eq("id", release).maybeSingle();
    if (!data) throw new Error("Unknown release");
  }
  const labels = [...new Set(String(form.get("labels") ?? "").split(",")
    .map((l) => l.trim().toLowerCase().slice(0, 24)).filter(Boolean))].slice(0, 6);
  const points = String(form.get("points") ?? "").trim();
  const { data: before } = await adminDb().from("features").select()
    .eq("org_id", orgId).eq("github_id", repo).eq("num", num).single();
  const next = {
    doc_id: doc,
    sprint_id: sprint,
    release_id: release,
    labels,
    points: points ? Number(points) : null,
    type: String(form.get("type")),
    milestone_id: milestone,
    title: String(form.get("title")).trim(),
    description: String(form.get("description")).trim(),
    priority: String(form.get("priority")),
    owner: String(form.get("owner")) || null,
    due: String(form.get("due")) || null,
    start: String(form.get("start")) || null,
  };
  const { error } = await adminDb().from("features").update(next).eq("org_id", orgId).eq("num", num);
  if (error) throw new Error(error.message);

  const names: Record<string, string> = {
    title: "title", description: "description", type: "type", priority: "priority", owner: "owner",
    points: "story points", start: "start date", due: "due date", labels: "labels",
    sprint_id: "sprint", milestone_id: "milestone", release_id: "release", doc_id: "spec page",
  };
  const plain = (v: unknown) => String(v ?? "").replace(/\r\n/g, "\n");
  const changed = (Object.keys(next) as (keyof typeof next)[])
    .filter((k) => plain(before?.[k]) !== plain(next[k]));
  await logChange(orgId, num, user.email, ...changed.map((k) =>
    k.endsWith("_id") || k === "description" ? `changed the ${names[k]}`
      : `set the ${names[k]} to ${plain(next[k]) || "none"}`));
  const parts = [changed.includes("title") && "title", changed.includes("description") && "body"]
    .filter(Boolean) as ("title" | "body")[];
  if (parts.length) after(() => pushIssue(orgId, num, parts));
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
  await pushIssue(orgId, num, ["state"], "closed");
  const { data: files } = await db.from("attachments").select("path").eq("org_id", orgId).eq("feature_num", num);
  if (files?.length) await db.storage.from("attachments").remove(files.map((x) => x.path));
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
  // Commenting, or being mentioned, starts watching the item.
  const { data: team } = await adminDb().from("memberships").select("email").eq("org_id", orgId);
  const tagged = mentioned(body, team?.map((m) => m.email) ?? []);
  await adminDb().from("watchers").upsert(
    [...new Set([user.email!, ...tagged])].map((email) => ({ org_id: orgId, feature_num: num, email })));
  if (rework) await logChange(orgId, num, user.email, "requested changes");

  // Sent after the page has responded, so commenting stays quick.
  after(() => alertTeam({
    orgId, repo, num, actor: user.email, rework, mentioned: tagged,
    message: `${user.email?.split("@")[0]} ${rework ? "requested changes" : "commented"}: ${
      body.replace(/^Changes requested: /, "").slice(0, 500)}`,
  }));
  const path = `/org/${orgId}/r/${repo}/features/${num}`;
  if (rework) after(() => pushIssue(orgId, num, ["state"]));
  // Only the name part of the email: the repository may be public.
  const who = user.email?.split("@")[0] ?? "Someone";
  const send = async () => {
    try {
      await sendToGitHub(orgId, num, user.id, who, body);
    } catch (e) {
      console.error(e);
      await adminDb().from("events").insert({
        org_id: orgId, github_id: Number(repo), key: `unsent-${Date.now()}`, feature_num: num,
        message: `A comment by ${who} on F-${num} was saved but not sent to GitHub`,
      });
    }
  };
  // The first comment creates the GitHub issue, so wait for it to avoid creating two.
  // Later comments are sent after the page has responded.
  const { data: f } = await adminDb().from("features").select("issue_number")
    .eq("org_id", orgId).eq("num", num).single();
  if (f?.issue_number) after(send);
  else await send();
  revalidatePath(path);
  redirect(path);
}

async function watch(orgId: string, repo: string, num: number, on: boolean) {
  "use server";
  const { user } = await hasRole(orgId, []);
  const db = adminDb();
  const { data: member } = await db.from("memberships").select("role")
    .eq("org_id", orgId).eq("user_id", user.id).maybeSingle();
  if (!member) throw new Error("Members only");
  const row = { org_id: orgId, feature_num: num, email: user.email! };
  const { error } = on ? await db.from("watchers").upsert(row) : await db.from("watchers").delete().match(row);
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}/features/${num}`);
}

async function attach(orgId: string, repo: string, num: number, form: FormData) {
  "use server";
  const { user, ok } = await hasRole(orgId, writers);
  if (!ok) throw new Error("Viewers cannot add files");
  const file = form.get("file") as File;
  if (!file?.size || file.size > 4 * 1024 * 1024) throw new Error("Choose a file of 4 MB or less");
  const db = adminDb();
  const { data: f } = await db.from("features").select("num")
    .eq("org_id", orgId).eq("github_id", repo).eq("num", num).maybeSingle();
  if (!f) throw new Error("Unknown work item");
  const name = file.name.slice(-120);
  const path = `${orgId}/${num}/${randomUUID()}`; // the shown name is kept in the table only
  const up = await db.storage.from("attachments").upload(path, file, { contentType: file.type || "application/octet-stream" });
  if (up.error) throw new Error(up.error.message);
  const { error } = await db.from("attachments").insert({
    org_id: orgId, feature_num: num, name, path, size: file.size, uploaded_by: user.email,
  });
  if (error) throw new Error(error.message);
  await logChange(orgId, num, user.email, `attached ${name}`);
  revalidatePath(`/org/${orgId}/r/${repo}/features/${num}`);
}

async function detach(orgId: string, repo: string, num: number, id: number) {
  "use server";
  const { user, ok } = await hasRole(orgId, writers);
  if (!ok) throw new Error("Viewers cannot remove files");
  const db = adminDb();
  const { data: a } = await db.from("attachments").select()
    .eq("org_id", orgId).eq("feature_num", num).eq("id", id).single();
  if (a.uploaded_by !== user.email && !(await hasRole(orgId, ["admin", "pm"])).ok) {
    throw new Error("Only the uploader, an admin or a PM can remove this");
  }
  await db.storage.from("attachments").remove([a.path]);
  const { error } = await db.from("attachments").delete().eq("id", a.id);
  if (error) throw new Error(error.message);
  await logChange(orgId, num, user.email, `removed ${a.name}`);
  revalidatePath(`/org/${orgId}/r/${repo}/features/${num}`);
}

type Props = {
  params: Promise<{ id: string; repo: string; num: string }>; searchParams: Promise<{ m?: string }>;
};

export default async function Feature({ params, searchParams }: Props) {
  const { id, repo, num } = await params;
  const { m } = await searchParams;
  const n = Number(num);
  if (!Number.isInteger(n)) notFound();
  const user = await requireUser();
  const db = await userDb();
  const { data: f } = await db.from("features").select().eq("org_id", id).eq("num", n).eq("github_id", repo).maybeSingle();
  if (!f) notFound();
  const ref = `F-${n}`;
  const [
    { ok }, { ok: canClose }, prs, commits, comments,
    work, { data: subtasks }, { data: deps }, { data: sprints }, { data: members }, { data: milestones }, { data: releases },
    docs, watchers, log, files, checks, reviews,
  ] = await Promise.all([
    hasRole(id, writers),
    hasRole(id, ["admin", "pm"]),
    db.from("pull_requests").select().eq("org_id", id).eq("github_id", repo).eq("feature_ref", ref),
    db.from("commits").select().eq("org_id", id).eq("github_id", repo).eq("feature_ref", ref)
      .order("committed_at", { ascending: false }).limit(30),
    db.from("comments").select().eq("org_id", id).eq("feature_num", n).order("created_at"),
    loadWork(id, repo),
    db.from("subtasks").select().eq("org_id", id).eq("feature_num", n).order("id"),
    db.from("dependencies").select().eq("org_id", id).eq("feature_num", n),
    db.from("sprints").select("id, name, state").eq("org_id", id).eq("github_id", repo).order("start"),
    db.from("memberships").select("email").eq("org_id", id),
    db.from("milestones").select().eq("org_id", id).eq("github_id", repo).order("id"),
    db.from("releases").select("id, version").eq("org_id", id).eq("github_id", repo).order("created_at"),
    db.from("docs").select("id, title").eq("org_id", id).eq("github_id", repo).order("title"),
    db.from("watchers").select("email").eq("org_id", id).eq("feature_num", n),
    db.from("history").select().eq("org_id", id).eq("feature_num", n).order("id", { ascending: false }).limit(30),
    db.from("attachments").select().eq("org_id", id).eq("feature_num", n).order("id"),
    db.from("checks").select("sha, name, state").eq("org_id", id).eq("github_id", repo).limit(1000),
    db.from("reviews").select("number, reviewer, state").eq("org_id", id).eq("github_id", repo),
  ]);
  const watching = !!watchers.data?.some((w) => w.email === user.email);
  const base = `/org/${id}/r/${repo}`;
  const spec = docs.data?.find((d) => d.id === f.doc_id);
  const item = work.find((x) => x.num === n)!;
  const blockers = work.filter((x) => deps?.some((d) => d.blocker_num === x.num));
  const candidates = work.filter((x) => x.num !== n && !blockers.includes(x));
  const complete = subtasks?.filter((x) => x.done).length ?? 0;

  const isTodo = !f.done && !f.rework && !prs.data?.length && !commits.data?.length;

  return (
    <>
      <Link className="back" href={`/org/${id}/r/${repo}/features`}>← Board</Link>
      <header className="page-head">
        <div>
          <h1><span className="tag ref">{ref}</span>{f.title}</h1>
          <p className="meta">
            <span className={`tag type-${f.type}`}>{types[f.type as keyof typeof types]}</span>
            <span className="tag">{item.status}</span>
            {(f.labels as string[] | undefined)?.map((l) => <span className="tag label" key={l}>{l}</span>)}
            <span className="muted">Put {ref} in the branch name or commit message.</span>
          </p>
        </div>
        <div className="actions">
        <form action={watch.bind(null, id, repo, n, !watching)}>
          <button className="ghost" aria-pressed={watching}>{watching ? "Watching" : "Watch"} · {watchers.data?.length ?? 0}</button>
        </form>
        {canClose && (
          <form action={toggleDone.bind(null, id, repo, n, !f.done)}>
            <button className="ghost">{f.done ? "Undo mark as done" : "Mark as done"}</button>
          </form>
        )}
        </div>
      </header>
      {m && <p className="notice" role="status">{m}</p>}
      {f.rework && <p className="warn">Changes requested. Waiting for an updated pull request.</p>}

      <div className="detail">
        <div>
          <section className="panel">
            <h2>Description</h2>
            {f.description ? <Rich text={f.description} base={base} /> : <p className="muted">No description yet.</p>}
            {spec && <p className="muted">Spec: <Link href={`${base}/specs/${spec.id}`}>{spec.title}</Link></p>}
          </section>

          <section className="panel">
            <h2>Subtasks<span className="count">{complete}/{subtasks?.length ?? 0}</span></h2>
            {!!subtasks?.length && <progress max={subtasks.length} value={complete} aria-label="Subtask progress" />}
            <ul className="rows">
              {subtasks?.map((t) => (
                <li key={t.id}>
                  {ok ? (
                    <form action={setSubtask.bind(null, id, repo, n, t.id, !t.done)}>
                      <button className={`check${t.done ? " on" : ""}`} aria-label={`${t.done ? "Reopen" : "Complete"} ${t.title}`}>✓</button>
                    </form>
                  ) : <span className={`check${t.done ? " on" : ""}`}>✓</span>}
                  <span className={t.done ? "who struck" : "who"}>{t.title}</span>
                  {ok && (
                    <form action={removeSubtask.bind(null, id, repo, n, t.id)}><button className="link">Remove</button></form>
                  )}
                </li>
              ))}
            </ul>
            {ok && (
              <form action={addSubtask.bind(null, id, repo, n)} className="toolbar">
                <label className="field grow"><span>New subtask</span>
                  <input name="title" maxLength={160} placeholder="A small step towards finishing this" required />
                </label>
                <button className="ghost">Add</button>
              </form>
            )}
          </section>

          <section className="panel">
            <h2>Blocked by</h2>
            {!blockers.length && <p className="muted">Nothing is blocking this item.</p>}
            <ul className="rows">
              {blockers.map((b) => (
                <li key={b.num}>
                  <Link className="tag ref" href={`/org/${id}/r/${repo}/features/${b.num}`}>{b.ref}</Link>
                  <span className={b.status === "Done" ? "who struck" : "who"}>{b.title}</span>
                  <span className="muted">{b.status}</span>
                  {ok && <form action={removeBlocker.bind(null, id, repo, n, b.num)}><button className="link">Remove</button></form>}
                </li>
              ))}
            </ul>
            {ok && candidates.length > 0 && (
              <form action={addBlocker.bind(null, id, repo, n)} className="toolbar">
                <label className="field grow"><span>Add a blocking item</span>
                  <select name="blocker" required defaultValue="">
                    <option value="" disabled>Choose a work item</option>
                    {candidates.map((c) => <option key={c.num} value={c.num}>{c.ref} {c.title}</option>)}
                  </select>
                </label>
                <button className="ghost">Add</button>
              </form>
            )}
          </section>

          <section className="panel">
            <h2>Attachments</h2>
            {!files.data?.length && <p className="muted">No files yet.</p>}
            <ul className="rows">
              {files.data?.map((a) => (
                <li key={a.id}>
                  <a className="who" href={`/api/files/${a.id}`}>{a.name}</a>
                  <span className="muted">{a.size < 1048576 ? `${Math.ceil(a.size / 1024)} KB` : `${(a.size / 1048576).toFixed(1)} MB`}</span>
                  {ok && (canClose || a.uploaded_by === user.email) && (
                    <form action={detach.bind(null, id, repo, n, a.id)}>
                      <ConfirmButton message={`Remove ${a.name}? This cannot be undone.`}>Remove</ConfirmButton>
                    </form>
                  )}
                </li>
              ))}
            </ul>
            {ok && (
              <form action={attach.bind(null, id, repo, n)} className="toolbar">
                <FileField />
                <SubmitButton className="ghost">Upload</SubmitButton>
              </form>
            )}
          </section>

          <section className="panel">
            <h2>Pull requests</h2>
            {!prs.data?.length && <p className="muted">No pull requests yet.</p>}
      <ul className="list">
        {prs.data?.map((p) => (
          <li key={`${p.github_id}-${p.number}`}>
            <span className="tag">{p.state}</span>{p.title}
            {p.state === "open" && <span className="health"><Health h={prHealth(p, checks.data ?? [], reviews.data ?? [])} /></span>}
            <div className="muted">{p.summary}</div>
          </li>
        ))}
      </ul>
          </section>

          <section className="panel">
            <h2>Commits</h2>
            {!commits.data?.length && <p className="muted">No commits yet.</p>}
      <ul className="list">
        {commits.data?.map((c) => (
          <li key={c.github_id + c.sha}>
            {c.message.split("\n")[0]} <span className="muted">({c.author})</span>
          </li>
        ))}
      </ul>
          </section>

          <section className="panel">
            <h2>Discussion</h2>
      <p className="muted">Comments are also posted to GitHub.</p>
      <ul className="list">
        {comments.data?.map((c) => (
          <li key={c.id}>
            <b>{c.author}</b>{" "}
            <span className="muted">
              <TimeAgo date={c.created_at} />
            </span>
            <Rich text={c.body} base={base} />
          </li>
        ))}
      </ul>
      {ok && (
        <form action={addComment.bind(null, id, repo, n)}>
          <MentionBox names={[...new Set(members?.map((x) => handle(x.email)) ?? [])]} />
          <div className="actions">
            <SubmitButton>Comment</SubmitButton>
            {canClose && <SubmitButton className="ghost" name="intent" value="rework">Request changes</SubmitButton>}
          </div>
        </form>
      )}
          </section>

          <details className="panel create">
            <summary>History</summary>
            {!log.data?.length && <p className="muted">No changes recorded yet.</p>}
            <ul className="rows">
              {log.data?.map((h) => (
                <li key={h.id}>
                  <span className="who"><b>{h.actor.split("@")[0]}</b> {h.change}</span>
                  <span className="muted"><TimeAgo date={h.created_at} /></span>
                </li>
              ))}
            </ul>
          </details>
        </div>

        <aside>
          {canClose ? (
            <form action={savePlan.bind(null, id, repo, n)} className="panel side"
              key={[f.title, f.description, f.type, f.priority, f.owner, f.points, f.sprint_id, f.start, f.due, f.milestone_id, f.release_id, f.labels?.join(), f.doc_id].join("|")}>
              <h2>Details</h2>
              <label className="field"><span>Title</span><input name="title" defaultValue={f.title} maxLength={120} required /></label>
              <label className="field"><span>Description</span><textarea name="description" rows={4} defaultValue={f.description} /></label>
              <div className="pair">
                <label className="field"><span>Type</span>
                  <select name="type" defaultValue={f.type}>
                    {Object.entries(types).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </label>
                <label className="field"><span>Priority</span>
                  <select name="priority" defaultValue={f.priority}>
                    {Object.entries(priorities).map(([v, t]) => <option key={v} value={v}>{t}</option>)}
                  </select>
                </label>
              </div>
              <label className="field"><span>Owner</span>
                <select name="owner" defaultValue={f.owner ?? ""}>
                  <option value="">No owner</option>
                  {members?.map((x) => <option key={x.email}>{x.email}</option>)}
                </select>
              </label>
              <div className="pair">
                <label className="field"><span>Story points</span>
                  <input name="points" type="number" min={0} max={100} defaultValue={f.points ?? ""} placeholder="None" />
                </label>
                <label className="field"><span>Sprint</span>
                  <select name="sprint" defaultValue={f.sprint_id ?? ""}>
                    <option value="">Backlog</option>
                    {sprints?.filter((x) => x.state !== "closed" || x.id === f.sprint_id)
                      .map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                </label>
              </div>
              <label className="field"><span>Milestone</span>
                <select name="milestone" defaultValue={f.milestone_id ?? ""}>
                  <option value="">No milestone</option>
                  {milestones?.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                </select>
              </label>
              <label className="field"><span>Release</span>
                <select name="release" defaultValue={f.release_id ?? ""}>
                  <option value="">Not in a release</option>
                  {releases?.map((x) => <option key={x.id} value={x.id}>{x.version}</option>)}
                </select>
              </label>
              <label className="field"><span>Spec page</span>
                <select name="doc" defaultValue={f.doc_id ?? ""}>
                  <option value="">None</option>
                  {docs.data?.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}
                </select>
              </label>
              <label className="field"><span>Labels (comma separated)</span>
                <input name="labels" defaultValue={f.labels?.join(", ")} placeholder="billing, mobile" />
              </label>
              <div className="pair">
                <DateField name="start" label="Start date" defaultValue={f.start ?? ""} />
                <DateField name="due" label="Due date" defaultValue={f.due ?? ""} />
              </div>
              <SubmitButton>Save changes</SubmitButton>
            </form>
          ) : (
            <div className="panel">
              <h2>Details</h2>
              <p className="muted">Owner: {f.owner ?? "none"}<br />Priority: {f.priority}<br />Due: {f.due ?? "not set"}</p>
            </div>
          )}
          {canClose && isTodo && (
            <form action={deleteFeature.bind(null, id, repo, n)}>
              <ConfirmButton message={`Delete ${ref} and its discussion? This cannot be undone.`}>
                Delete item
              </ConfirmButton>
            </form>
          )}
        </aside>
      </div>
    </>
  );
}
