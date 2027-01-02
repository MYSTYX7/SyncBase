import Link from "next/link";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { pushIssue } from "@/lib/sync";
import ConfirmButton from "@/app/confirm-button";
import DialogButton from "@/app/dialog-button";
import SubmitButton from "@/app/submit-button";
import TimeAgo from "@/app/time-ago";
import { adminDb, userDb } from "@/lib/db";
import { addFeature } from "@/lib/new-feature";
import { hasRole } from "@/lib/roles";

const team = ["admin", "pm", "engineer"];
const leads = ["admin", "pm"];
const level = (v: FormDataEntryValue | null) => Math.min(5, Math.max(1, Number(v) || 3));

async function allow(orgId: string, roles: string[]) {
  const { user, ok } = await hasRole(orgId, roles);
  if (!ok) throw new Error("Not allowed");
  return user;
}
function done(orgId: string, error?: { message: string } | null) {
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/ideas`);
}
const fields = (form: FormData) => ({
  title: String(form.get("title")).trim(),
  description: String(form.get("description")).trim(),
  source: String(form.get("source")).trim().slice(0, 80),
  impact: level(form.get("impact")),
  effort: level(form.get("effort")),
});

async function addIdea(orgId: string, form: FormData) {
  "use server";
  const user = await allow(orgId, team);
  const { error } = await adminDb().from("ideas").insert({ ...fields(form), org_id: orgId, author: user.email });
  done(orgId, error);
}
async function editIdea(orgId: string, idea: number, form: FormData) {
  "use server";
  await allow(orgId, leads);
  const { error } = await adminDb().from("ideas").update(fields(form)).eq("org_id", orgId).eq("id", idea);
  done(orgId, error);
}
async function vote(orgId: string, idea: number, on: boolean) {
  "use server";
  const user = await allow(orgId, team);
  const db = adminDb();
  const { data } = await db.from("ideas").select("id").eq("org_id", orgId).eq("id", idea).maybeSingle();
  if (!data) throw new Error("Unknown idea");
  const { error } = on
    ? await db.from("idea_votes").upsert({ idea_id: idea, org_id: orgId, user_id: user.id })
    : await db.from("idea_votes").delete().eq("idea_id", idea).eq("user_id", user.id);
  done(orgId, error);
}
async function setStatus(orgId: string, idea: number, status: "new" | "declined") {
  "use server";
  await allow(orgId, leads);
  const { error } = await adminDb().from("ideas").update({ status }).eq("org_id", orgId).eq("id", idea);
  done(orgId, error);
}
async function removeIdea(orgId: string, idea: number) {
  "use server";
  await allow(orgId, leads);
  const { error } = await adminDb().from("ideas").delete().eq("org_id", orgId).eq("id", idea);
  done(orgId, error);
}
async function promote(orgId: string, idea: number, form: FormData) {
  "use server";
  const user = await allow(orgId, leads);
  const db = adminDb();
  const { data: i } = await db.from("ideas").select().eq("org_id", orgId).eq("id", idea).single();
  if (!i || i.feature_num) return;
  const repo = Number(form.get("repo"));
  const num = await addFeature(orgId, repo, {
    title: i.title, description: i.description, type: String(form.get("type")),
  }, user.email);
  after(() => pushIssue(orgId, num, ["title", "body"]));
  const { error } = await db.from("ideas").update({ status: "planned", github_id: repo, feature_num: num })
    .eq("org_id", orgId).eq("id", idea);
  done(orgId, error);
}

type Idea = {
  id: number; title: string; description: string; source: string; impact: number; effort: number;
  status: "new" | "planned" | "declined"; author: string; github_id: number | null; feature_num: number | null; created_at: string;
};

function IdeaFields({ idea }: { idea?: Idea }) {
  const scale = (name: "impact" | "effort", label: string) => (
    <label className="field"><span>{label}</span>
      <select name={name} defaultValue={idea?.[name] ?? 3}>
        {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}{n === 1 ? " (low)" : n === 5 ? " (high)" : ""}</option>)}
      </select>
    </label>
  );
  return (
    <div className="stack-form">
      <label className="field"><span>Title</span>
        <input name="title" defaultValue={idea?.title} maxLength={120} placeholder="What is the idea?" required />
      </label>
      <label className="field"><span>Description</span>
        <textarea name="description" rows={3} defaultValue={idea?.description} placeholder="Which problem does it solve?" />
      </label>
      <label className="field"><span>Requested by</span>
        <input name="source" defaultValue={idea?.source} maxLength={80} placeholder="Customer, teammate or channel" />
      </label>
      <div className="pair">{scale("impact", "Impact")}{scale("effort", "Effort")}</div>
    </div>
  );
}

const tabs = { new: "Inbox", planned: "Planned", declined: "Declined" } as const;

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ tab?: string; new?: string }> };

export default async function Ideas({ params, searchParams }: Props) {
  const { id } = await params;
  const query = await searchParams;
  const tab = query.tab === "planned" || query.tab === "declined" ? query.tab : "new";
  const db = await userDb();
  const [{ user, ok: canAdd }, { ok: lead }, ideas, votes, repos] = await Promise.all([
    hasRole(id, team),
    hasRole(id, leads),
    db.from("ideas").select().eq("org_id", id).order("created_at", { ascending: false }),
    db.from("idea_votes").select("idea_id, user_id").eq("org_id", id),
    db.from("repositories").select("github_id, full_name").eq("org_id", id).order("full_name"),
  ]);
  if (ideas.error) throw new Error(ideas.error.message);

  const all = (ideas.data as Idea[]).map((i) => {
    const mine = votes.data?.filter((v) => v.idea_id === i.id) ?? [];
    return {
      ...i, votes: mine.length, voted: mine.some((v) => v.user_id === user.id),
      // More impact and support raise the score; more effort lowers it.
      score: (i.impact * (mine.length + 1)) / i.effort,
    };
  });
  const list = all.filter((i) => i.status === tab).sort((a, b) => b.score - a.score);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Idea inbox</h1>
          <p className="muted">Score = impact × (votes + 1) ÷ effort. Highest first.</p>
        </div>
        {canAdd && (
          <DialogButton label="New idea" title="New idea" open={query.new === "1"}>
            <form action={addIdea.bind(null, id)}>
              <IdeaFields />
              <footer><SubmitButton>Add idea</SubmitButton></footer>
            </form>
          </DialogButton>
        )}
      </header>

      <nav className="segmented" aria-label="Idea status">
        {Object.entries(tabs).map(([key, label]) => (
          <Link key={key} className={tab === key ? "active" : ""} href={`/org/${id}/ideas?tab=${key}`}>
            {label} {all.filter((i) => i.status === key).length}
          </Link>
        ))}
      </nav>

      {!list.length && <p className="muted empty">Nothing here yet.</p>}
      <ul className="list ideas">
        {list.map((i) => (
          <li key={i.id}>
            <form action={vote.bind(null, id, i.id, !i.voted)}>
              <button className={`vote${i.voted ? " on" : ""}`} disabled={!canAdd}
                aria-label={i.voted ? "Remove your vote" : "Vote for this idea"} aria-pressed={i.voted}>
                ▲<b>{i.votes}</b>
              </button>
            </form>
            <div className="who">
              <strong>{i.title}</strong>
              {i.description && <p className="pre muted">{i.description}</p>}
              <p className="muted">
                {i.source && <>Requested by {i.source} · </>}
                Added by {i.author.split("@")[0]} <TimeAgo date={i.created_at} /> · Impact {i.impact} · Effort {i.effort}
              </p>
              {i.feature_num && repos.data?.some((r) => r.github_id === i.github_id) && (
                <Link className="tag ref" href={`/org/${id}/r/${i.github_id}/features/${i.feature_num}`}>F-{i.feature_num}</Link>
              )}
              {lead && (
                <div className="actions">
                  {!i.feature_num && !!repos.data?.length && (
                    <DialogButton label="Add to board" title="Add to board">
                      <form action={promote.bind(null, id, i.id)}>
                        <div className="stack-form">
                          <label className="field"><span>Repository</span>
                            <select name="repo">
                              {repos.data.map((r) => <option key={r.github_id} value={r.github_id}>{r.full_name}</option>)}
                            </select>
                          </label>
                          <label className="field"><span>Type</span>
                            <select name="type"><option value="feature">Feature</option><option value="bug">Bug</option><option value="task">Task</option></select>
                          </label>
                        </div>
                        <footer><SubmitButton>Create work item</SubmitButton></footer>
                      </form>
                    </DialogButton>
                  )}
                  <DialogButton label="Edit" title="Edit idea" className="ghost">
                    <form action={editIdea.bind(null, id, i.id)}>
                      <IdeaFields idea={i} />
                      <footer><SubmitButton>Save changes</SubmitButton></footer>
                    </form>
                  </DialogButton>
                  {!i.feature_num && (
                    <form action={setStatus.bind(null, id, i.id, i.status === "declined" ? "new" : "declined")}>
                      <SubmitButton className="ghost">{i.status === "declined" ? "Reopen" : "Decline"}</SubmitButton>
                    </form>
                  )}
                  <form action={removeIdea.bind(null, id, i.id)}>
                    <ConfirmButton message={`Delete the idea "${i.title}"? This cannot be undone.`}>Delete</ConfirmButton>
                  </form>
                </div>
              )}
            </div>
            <div className="score"><b>{i.score.toFixed(1)}</b><span>score</span></div>
          </li>
        ))}
      </ul>
    </>
  );
}
