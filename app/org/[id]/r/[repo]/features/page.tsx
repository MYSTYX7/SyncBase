import Link from "next/link";
import { revalidatePath } from "next/cache";
import { adminDb, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";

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
  });
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}/features`);
}

export default async function Board({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const [{ ok }, features, prs, commits] = await Promise.all([
    hasRole(id, ["admin", "pm"]),
    db.from("features").select().eq("org_id", id).eq("github_id", repo).order("num"),
    db.from("pull_requests").select("feature_ref, state").eq("org_id", id).eq("github_id", repo),
    db.from("commits").select("feature_ref, committed_at").eq("org_id", id).eq("github_id", repo)
      .order("committed_at", { ascending: false }).limit(1000),
  ]);

  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
  const cards = (features.data ?? []).map((f) => {
    const ref = `F-${f.num}`;
    const states = (prs.data ?? []).filter((p) => p.feature_ref === ref).map((p) => p.state);
    const last = commits.data?.find((c) => c.feature_ref === ref)?.committed_at;
    const status = f.rework ? "In progress"
      : f.done ? "Done"
      : states.includes("open") ? "In review"
      : states.includes("merged") ? "Done"
      : last || states.length ? "In progress" : "To do";
    const stale = status !== "Done" && last && Date.now() - Date.parse(last) > 3 * 86400000;
    const overdue = status !== "Done" && !!f.due && f.due < today;
    return { ...f, ref, status, stale, overdue };
  });

  return (
    <>
      <h1>Features</h1>
      {ok && (
        <form action={createFeature.bind(null, id, repo)}>
          <input name="title" placeholder="New feature title" maxLength={120} required />{" "}
          <input name="description" placeholder="What should it do?" />{" "}
          <button>Add</button>
        </form>
      )}
      <div className="grid board">
        {["To do", "In progress", "In review", "Done"].map((status) => (
          <section key={status}>
            <h2>{status}</h2>
            {cards.filter((c) => c.status === status).map((c) => (
              <Link className="card item" key={c.num} href={`/org/${id}/r/${repo}/features/${c.num}`}>
                <span className="tag ref">{c.ref}</span>
                <span className={`tag ${c.priority}`}>{c.priority}</span>
                <div>{c.title}</div>
                {(c.owner || c.due) && (
                  <div className="muted">{[c.owner?.split("@")[0], c.due && `due ${c.due}`].filter(Boolean).join(", ")}</div>
                )}
                {c.rework && <div className="warn">Changes requested</div>}
                {c.overdue && <div className="warn">Overdue</div>}
                {c.stale && <div className="muted">No commits for 3+ days</div>}
              </Link>
            ))}
          </section>
        ))}
      </div>
    </>
  );
}
