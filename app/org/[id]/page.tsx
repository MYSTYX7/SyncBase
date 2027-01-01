import Link from "next/link";
import { userDb } from "@/lib/db";

export default async function Repos({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { data } = await (await userDb()).from("repositories").select().eq("org_id", id);
  return (
    <>
      <h1>Repositories</h1>
      {!data?.length && <p className="muted empty">No repositories connected yet. Add one in Settings.</p>}
      <div className="grid">
        {data?.map((r) => (
          <Link className="card" key={r.github_id} href={`/org/${id}/r/${r.github_id}`}>
            {r.full_name}
          </Link>
        ))}
      </div>
    </>
  );
}
