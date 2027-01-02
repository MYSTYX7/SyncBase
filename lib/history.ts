import { adminDb } from "@/lib/db";

// A failed history entry is logged but never undoes the change itself.
export async function logChange(orgId: string, num: number, actor: string | undefined, ...changes: string[]) {
  if (!changes.length) return;
  const { error } = await adminDb().from("history").insert(
    changes.map((change) => ({ org_id: orgId, feature_num: num, actor: actor ?? "Someone", change })));
  if (error) console.error(error);
}
