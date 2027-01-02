import Health from "@/app/health";
import { prHealth } from "@/lib/ci";
import { userDb } from "@/lib/db";

const labels: Record<string, string> = { open: "In review", merged: "Done", closed: "Closed" };

export default async function Pulls({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const [{ data }, checks, reviews] = await Promise.all([
    db.from("pull_requests").select("*, repositories(full_name)").eq("org_id", id).eq("github_id", repo)
      .order("number", { ascending: false }),
    db.from("checks").select("sha, name, state").eq("org_id", id).eq("github_id", repo).limit(1000),
    db.from("reviews").select("number, reviewer, state").eq("org_id", id).eq("github_id", repo),
  ]);
  return (
    <>
      <h1>Pull requests</h1>
      {!data?.length && <p className="muted empty">No pull requests received yet.</p>}
      <ul className="list">
        {data?.map((p) => (
          <li key={`${p.github_id}-${p.number}`}>
            <span className="tag">{labels[p.state] ?? p.state}</span>
            <span className="tag ref">{p.feature_ref ?? "Unlinked"}</span>
            <a href={`https://github.com/${p.repositories?.full_name}/pull/${p.number}`} target="_blank">
              {p.title}
            </a>
            {p.state === "open" && <span className="health"><Health h={prHealth(p, checks.data ?? [], reviews.data ?? [])} /></span>}
            <div className="muted">{p.summary?.split("\n").slice(0, 3).join(" ")}</div>
          </li>
        ))}
      </ul>
    </>
  );
}
