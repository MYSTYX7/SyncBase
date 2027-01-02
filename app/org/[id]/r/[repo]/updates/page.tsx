import TimeAgo from "@/app/time-ago";
import Link from "next/link";
import { requireUser, userDb } from "@/lib/db";

export default async function Updates({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const user = await requireUser();
  const [{ data: seen }, { data }] = await Promise.all([
    db.from("seen").select("seen_at").eq("org_id", id).eq("github_id", repo).eq("user_id", user.id).maybeSingle(),
    db.from("events").select().eq("org_id", id).eq("github_id", repo)
      .order("created_at", { ascending: false }).limit(50),
  ]);
  const since = seen ? Date.parse(seen.seen_at) : Date.now() - 7 * 86400000;
  return (
    <>
      <h1>Updates</h1>
      {!data?.length && <p className="muted empty">Nothing yet. Pull requests, replies and change requests appear here.</p>}
      <ul className="list">
        {data?.map((e) => (
          <li key={e.key}>
            {e.feature_num && (
              <Link className="tag ref" href={`/org/${id}/r/${repo}/features/${e.feature_num}`}>F-{e.feature_num}</Link>
            )}
            {e.message}
            {e.actor !== user.email && Date.parse(e.created_at) > since && <span className="new">New</span>}
            <div className="muted">
              <TimeAgo date={e.created_at} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
