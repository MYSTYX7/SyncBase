import Link from "next/link";
import { revalidatePath } from "next/cache";
import Sortable from "@/app/sortable";
import { adminDb, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";
import { loadWork, types } from "@/lib/work";

async function saveOrder(orgId: string, repo: string, order: number[]) {
  "use server";
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
  const db = adminDb();
  const results = await Promise.all(order.slice(0, 500).map((num, i) =>
    db.from("features").update({ rank: i + 1 }).eq("org_id", orgId).eq("github_id", repo).eq("num", num)));
  const failed = results.find((r) => r.error);
  if (failed?.error) throw new Error(failed.error.message);
  revalidatePath(`/org/${orgId}/r/${repo}`, "layout");
}

export default async function Backlog({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const [{ ok }, work, sprints] = await Promise.all([
    hasRole(id, ["admin", "pm"]),
    loadWork(id, repo),
    db.from("sprints").select("id, name").eq("org_id", id).eq("github_id", repo),
  ]);
  const rows = work.filter((f) => f.status !== "Done").map((f) => ({
    key: f.num,
    node: (
      <div className="who">
        <div className="meta">
          <span className="tag ref">{f.ref}</span>
          <Link href={`/org/${id}/r/${repo}/features/${f.num}`} draggable={false}>{f.title}</Link>
        </div>
        <div className="meta">
          <span className={`tag type-${f.type}`}>{types[f.type as keyof typeof types]}</span>
          <span className={`tag ${f.priority}`}>{f.priority}</span>
          {(f.labels as string[] | undefined)?.map((l) => <span className="tag label" key={l}>{l}</span>)}
          <span className="muted">
            {[f.status, sprints.data?.find((s) => s.id === f.sprint_id)?.name ?? "No sprint", f.points != null && `${f.points} pts`]
              .filter(Boolean).join(" · ")}
          </span>
        </div>
      </div>
    ),
  }));
  return (
    <>
      <h1>Backlog</h1>
      <p className="muted">{ok ? "Drag items into priority order. The board follows it." : "Open work in priority order."}</p>
      {rows.length ? <Sortable rows={rows} save={saveOrder.bind(null, id, repo)} editable={ok} />
        : <p className="muted empty">No open work items.</p>}
    </>
  );
}
