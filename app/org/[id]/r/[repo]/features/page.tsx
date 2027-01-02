import SubmitButton from "@/app/submit-button";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { pushIssue } from "@/lib/sync";
import FilterForm from "@/app/filter-form";
import DialogButton from "@/app/dialog-button";
import { addFeature } from "@/lib/new-feature";
import { adminDb, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";
import { loadWork, priorities, statuses, types } from "@/lib/work";

async function createFeature(orgId: string, repo: string, form: FormData) {
  "use server";
  const { user, ok } = await hasRole(orgId, ["admin", "pm"]);
  if (!ok) throw new Error("Admins and PMs only");
  const num = await addFeature(orgId, repo, {
    title: String(form.get("title")).trim(),
    description: String(form.get("description")).trim(),
    type: String(form.get("type")),
    priority: String(form.get("priority")),
  }, user.email);
  after(() => pushIssue(orgId, num, ["title", "body"]));
  revalidatePath(`/org/${orgId}/r/${repo}/features`);
}

const keys = ["q", "type", "priority", "owner", "sprint", "label"] as const;

// Saved views are personal: a name for a set of filters.
async function saveView(orgId: string, repo: string, query: string, form: FormData) {
  "use server";
  const { user, ok } = await hasRole(orgId, ["admin", "pm", "engineer", "viewer"]);
  if (!ok) throw new Error("Members only");
  const given = new URLSearchParams(query);
  const clean = new URLSearchParams(keys.flatMap((k) => (given.get(k) ? [[k, given.get(k)!]] : [])));
  const { error } = await adminDb().from("saved_views").insert({
    org_id: orgId, github_id: Number(repo), user_id: user.id,
    name: String(form.get("name")).trim().slice(0, 40), query: clean.toString(),
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}/features`);
}

async function removeView(orgId: string, repo: string, view: number) {
  "use server";
  const { user } = await hasRole(orgId, []);
  const { error } = await adminDb().from("saved_views").delete()
    .eq("org_id", orgId).eq("id", view).eq("user_id", user.id);
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}/features`);
}

const options = (map: Record<string, string>) =>
  Object.entries(map).map(([value, text]) => <option key={value} value={value}>{text}</option>);

type Props = {
  params: Promise<{ id: string; repo: string }>;
  searchParams: Promise<{ q?: string; type?: string; priority?: string; owner?: string; sprint?: string; label?: string; new?: string }>;
};

export default async function Board({ params, searchParams }: Props) {
  const { id, repo } = await params;
  const { new: fresh, ...filter } = await searchParams;
  const db = await userDb();
  const [{ ok }, work, members, sprints, views] = await Promise.all([
    hasRole(id, ["admin", "pm"]),
    loadWork(id, repo),
    db.from("memberships").select("email").eq("org_id", id).order("email"),
    db.from("sprints").select("id, name, state").eq("org_id", id).eq("github_id", repo).order("start"),
    db.from("saved_views").select().eq("org_id", id).eq("github_id", repo).order("name"),
  ]);
  const labels = [...new Set(work.flatMap((f) => (f.labels ?? []) as string[]))].sort();
  const current = new URLSearchParams(Object.entries(filter).filter(([, v]) => v) as [string, string][]).toString();
  const q = (filter.q ?? "").trim().toLowerCase();
  const cards = work.filter((f) =>
    (!q || `${f.ref} ${f.title} ${f.description}`.toLowerCase().includes(q)) &&
    (!filter.type || f.type === filter.type) &&
    (!filter.priority || f.priority === filter.priority) &&
    (!filter.owner || f.owner === filter.owner) &&
    (!filter.label || f.labels?.includes(filter.label)) &&
    (!filter.sprint || String(f.sprint_id) === filter.sprint));
  const filtered = Object.values(filter).some(Boolean);
  const base = `/org/${id}/r/${repo}/features`;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Board</h1>
          <p className="muted">{filtered ? `${cards.length} of ${work.length}` : work.length} work items</p>
        </div>
      </header>

      {ok && (
        <details className="panel create" open={fresh === "1"}>
          <summary>New work item</summary>
          <form action={createFeature.bind(null, id, repo)} className="form-grid">
            <label className="field wide"><span>Title</span>
              <input name="title" placeholder="Short summary of the work" maxLength={120} required />
            </label>
            <label className="field"><span>Type</span>
              <select name="type" defaultValue="feature">{options(types)}</select>
            </label>
            <label className="field"><span>Priority</span>
              <select name="priority" defaultValue="medium">{options(priorities)}</select>
            </label>
            <label className="field full"><span>Description</span>
              <textarea name="description" rows={3} placeholder="What should it do?" />
            </label>
            <div className="full"><SubmitButton>Create item</SubmitButton></div>
          </form>
        </details>
      )}

      <FilterForm key={JSON.stringify(filter)}>
        <label className="field grow"><span>Search</span>
          <input name="q" type="search" defaultValue={filter.q} placeholder="Title, description or F-number" />
        </label>
        <label className="field"><span>Type</span>
          <select name="type" defaultValue={filter.type ?? ""}><option value="">All types</option>{options(types)}</select>
        </label>
        <label className="field"><span>Priority</span>
          <select name="priority" defaultValue={filter.priority ?? ""}>
            <option value="">All priorities</option>{options(priorities)}
          </select>
        </label>
        <label className="field"><span>Owner</span>
          <select name="owner" defaultValue={filter.owner ?? ""}>
            <option value="">Anyone</option>
            {members.data?.map((m) => <option key={m.email} value={m.email}>{m.email.split("@")[0]}</option>)}
          </select>
        </label>
        <label className="field"><span>Sprint</span>
          <select name="sprint" defaultValue={filter.sprint ?? ""}>
            <option value="">All sprints</option>
            {sprints.data?.map((s) => <option key={s.id} value={s.id}>{s.name}{s.state === "active" ? " (active)" : ""}</option>)}
          </select>
        </label>
        <label className="field"><span>Label</span>
          <select name="label" defaultValue={filter.label ?? ""}>
            <option value="">All labels</option>
            {labels.map((l) => <option key={l} value={l}>{l}</option>)}
          </select>
        </label>
        <button className="ghost">Search</button>
        {filtered && <Link className="clear" href={base}>Clear</Link>}
      </FilterForm>

      {(!!views.data?.length || filtered) && (
        <div className="views">
          {views.data?.map((v) => (
            <span className={`chip${v.query === current ? " on" : ""}`} key={v.id}>
              <Link href={`${base}?${v.query}`}>{v.name}</Link>
              <form action={removeView.bind(null, id, repo, v.id)}><button className="link" aria-label={`Remove view ${v.name}`}>×</button></form>
            </span>
          ))}
          {filtered && !views.data?.some((v) => v.query === current) && (
            <DialogButton label="Save view" title="Save view" className="ghost">
              <form action={saveView.bind(null, id, repo, current)}>
                <label className="field"><span>Name</span><input name="name" maxLength={40} placeholder="My open bugs" required /></label>
                <footer><SubmitButton>Save</SubmitButton></footer>
              </form>
            </DialogButton>
          )}
        </div>
      )}

      <div className="grid board">
        {statuses.map((status) => {
          const column = cards.filter((c) => c.status === status);
          return (
            <section key={status}>
              <h2>{status}<span className="count">{column.length}</span></h2>
              {column.map((c) => (
                <Link className="card item" key={c.num} href={`${base}/${c.num}`}>
                  <div className="meta">
                    <span className="tag ref">{c.ref}</span>
                    <span className={`tag type-${c.type}`}>{types[c.type as keyof typeof types]}</span>
                    <span className={`tag ${c.priority}`}>{c.priority}</span>
                    {(c.labels as string[] | undefined)?.map((l) => <span className="tag label" key={l}>{l}</span>)}
                  </div>
                  <div className="title">{c.title}</div>
                  <div className="muted">
                    {[c.owner?.split("@")[0], c.due && `due ${c.due}`, c.points != null && `${c.points} pts`,
                      c.parts > 0 && `${c.partsDone}/${c.parts} subtasks`].filter(Boolean).join(" · ")}
                  </div>
                  {c.blockers.length > 0 && <div className="warn">Blocked by {c.blockers.join(", ")}</div>}
                  {c.rework && <div className="warn">Changes requested</div>}
                  {c.ciFailed && <div className="warn">Checks failed</div>}
                  {c.reviewChanges && <div className="warn">Review asked for changes</div>}
                  {c.overdue && <div className="warn">Overdue</div>}
                  {c.stale && <div className="muted">No commits for 3+ days</div>}
                </Link>
              ))}
              {!column.length && <p className="muted none">No items</p>}
            </section>
          );
        })}
      </div>
    </>
  );
}
