import { adminDb } from "@/lib/db";
import { logChange } from "@/lib/history";

// Adds a work item with the organization's next F-number. Check permissions before calling.
export async function addFeature(orgId: string, repo: string | number, fields: {
  title: string; description: string; type?: string; priority?: string; issue_number?: number;
}, actor?: string) {
  const db = adminDb();
  const { data: linked } = await db.from("repositories").select("github_id")
    .eq("org_id", orgId).eq("github_id", repo).maybeSingle();
  if (!linked) throw new Error("Repository not connected");
  const { data: last } = await db.from("features").select("num")
    .eq("org_id", orgId).order("num", { ascending: false }).limit(1).maybeSingle();
  const num = (last?.num ?? 0) + 1;
  const { error } = await db.from("features").insert({ ...fields, org_id: orgId, github_id: linked.github_id, num });
  if (error) throw new Error(error.message);
  await logChange(orgId, num, actor, "created this item");
  return num;
}
