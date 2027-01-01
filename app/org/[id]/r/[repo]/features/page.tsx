import SubmitButton from "@/app/submit-button";
import Link from "next/link";
import { revalidatePath } from "next/cache";
import FilterForm from "@/app/filter-form";
import { adminDb, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";
import { loadWork, priorities, statuses, types } from "@/lib/work";

async function createFeature(orgId: string, repo: string, form: FormData) {
  "use server";
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
  const db = adminDb();
  const { data: linked } = await db.from("repositories").select("github_id")
    .eq("org_id", orgId).eq("github_id", repo).maybeSingle();
  if (!linked) throw new Error("Repository not connected");
  const { data: last } = await db.from("features").select("num")
    .eq("org_id", orgId).order("num", { ascending: false }).limit(1).maybeSingle();
  const { error } = await db.from("features").insert({
    org_id: orgId,
    github_id: linked.github_id,
    num: (last?.num ?? 0) + 1,
    title: String(form.get("title")).trim(),
    description: String(form.get("description")).trim(),
    type: String(form.get("type")),
    priority: String(form.get("priority")),
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}/features`);
}

const options = (map: Record<string, string>) =>
  Object.entries(map).map(([value, text]) => <option key={value} value={value}>{text}</option>);

type Props = {
  params: Promise<{ id: string; repo: string }>;
  searchParams: Promise<{ q?: string; type?: string; priority?: string; owner?: string; sprint?: string }>;
};

export default async function Board({ params, searchParams }: Props) {
  const { id, repo } = await params;
  const filter = await searchParams;
  const db = await userDb();
  const [{ ok }, work, members, sprints] = await Promise.all([
    hasRole(id, ["admin", "pm"]),
    loadWork(id, repo),
    db.from("memberships").select("email").eq("org_id", id).order("email"),
    db.from("sprints").select("id, name, state").eq("org_id", id).eq("github_id", repo).order("start"),
  ]);
  const q = (filter.q ?? "").trim().toLowerCase();
  const cards = work.filter((f) =>
    (!q || `${f.ref} ${f.title} ${f.description}`.toLowerCase().includes(q)) &&
    (!filter.type || f.type === filter.type) &&
    (!filter.priority || f.priority === filter.priority) &&
    (!filter.owner || f.owner === filter.owner) &&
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
        <details className="panel create">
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
        <button className="ghost">Search</button>
        {filtered && <Link className="clear" href={base}>Clear</Link>}
      </FilterForm>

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
                  </div>
                  <div className="title">{c.title}</div>
                  <div className="muted">
                    {[c.owner?.split("@")[0], c.due && `due ${c.due}`, c.points != null && `${c.points} pts`,
                      c.parts > 0 && `${c.partsDone}/${c.parts} subtasks`].filter(Boolean).join(" · ")}
                  </div>
                  {c.blockers.length > 0 && <div className="warn">Blocked by {c.blockers.join(", ")}</div>}
                  {c.rework && <div className="warn">Changes requested</div>}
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
