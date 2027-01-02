"use server";
import { requireUser, userDb } from "@/lib/db";

export type Hit = { kind: string; label: string; href: string };

// Row level security limits results to the user's organizations.
export async function search(orgId: string, query: string): Promise<Hit[]> {
  await requireUser();
  const q = query.trim().slice(0, 60).replace(/[\\%_]/g, "\\$&");
  if (q.length < 2) return [];
  const db = await userDb();
  const num = /^f-?(\d+)$/i.exec(q)?.[1];
  const items = db.from("features").select("num, title, github_id").eq("org_id", orgId).limit(6);
  const [repos, features, prs] = await Promise.all([
    db.from("repositories").select("github_id, full_name").eq("org_id", orgId).ilike("full_name", `%${q}%`).limit(5),
    num ? items.eq("num", Number(num)) : items.ilike("title", `%${q}%`),
    db.from("pull_requests").select("github_id, number, title").eq("org_id", orgId).ilike("title", `%${q}%`).limit(5),
  ]);
  const base = `/org/${orgId}/r`;
  return [
    ...(repos.data ?? []).map((r) => ({ kind: "Repository", label: r.full_name, href: `${base}/${r.github_id}` })),
    ...(features.data ?? []).map((f) => ({ kind: `F-${f.num}`, label: f.title, href: `${base}/${f.github_id}/features/${f.num}` })),
    ...(prs.data ?? []).map((p) => ({ kind: `PR #${p.number}`, label: p.title, href: `${base}/${p.github_id}/pulls` })),
  ];
}
