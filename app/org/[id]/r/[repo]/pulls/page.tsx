import { userDb } from "@/lib/db";

const labels: Record<string, string> = { open: "In review", merged: "Done", closed: "Closed" };

export default async function Pulls({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const { data } = await (await userDb())
    .from("pull_requests").select("*, repositories(full_name)").eq("org_id", id).eq("github_id", repo)
    .order("number", { ascending: false });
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
            <div className="muted">{p.summary?.split("\n").slice(0, 3).join(" ")}</div>
          </li>
        ))}
      </ul>
    </>
  );
}
