import TimeAgo from "@/app/time-ago";
import Link from "next/link";
import { userDb } from "@/lib/db";

export default async function Updates({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const { data } = await (await userDb()).from("events").select()
    .eq("org_id", id).eq("github_id", repo)
    .order("created_at", { ascending: false }).limit(50);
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
            <div className="muted">
              <TimeAgo date={e.created_at} />
            </div>
          </li>
        ))}
      </ul>
    </>
  );
}
