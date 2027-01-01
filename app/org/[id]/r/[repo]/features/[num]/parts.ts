"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { adminDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";

// Subtasks and dependencies. Engineers may change them too.
async function check(orgId: string, repo: string, num: number) {
  if (!(await hasRole(orgId, ["admin", "pm", "engineer"])).ok) throw new Error("Viewers cannot edit");
  const { data } = await adminDb().from("features").select("num")
    .eq("org_id", orgId).eq("github_id", repo).eq("num", num).maybeSingle();
  if (!data) throw new Error("Unknown work item");
}

const path = (orgId: string, repo: string, num: number) => `/org/${orgId}/r/${repo}/features/${num}`;

function finish(orgId: string, repo: string, num: number, error?: { message: string } | null) {
  if (error) throw new Error(error.message);
  revalidatePath(path(orgId, repo, num));
}

export async function addSubtask(orgId: string, repo: string, num: number, form: FormData) {
  await check(orgId, repo, num);
  const { error } = await adminDb().from("subtasks")
    .insert({ org_id: orgId, feature_num: num, title: String(form.get("title")).trim() });
  finish(orgId, repo, num, error);
}

export async function setSubtask(orgId: string, repo: string, num: number, subtask: number, done: boolean) {
  await check(orgId, repo, num);
  const { error } = await adminDb().from("subtasks").update({ done })
    .eq("org_id", orgId).eq("feature_num", num).eq("id", subtask);
  finish(orgId, repo, num, error);
}

export async function removeSubtask(orgId: string, repo: string, num: number, subtask: number) {
  await check(orgId, repo, num);
  const { error } = await adminDb().from("subtasks").delete()
    .eq("org_id", orgId).eq("feature_num", num).eq("id", subtask);
  finish(orgId, repo, num, error);
}

export async function addBlocker(orgId: string, repo: string, num: number, form: FormData) {
  await check(orgId, repo, num);
  const blocker = Number(form.get("blocker"));
  await check(orgId, repo, blocker);
  const db = adminDb();
  const { data: all, error: e } = await db.from("dependencies").select().eq("org_id", orgId);
  if (e) throw new Error(e.message);
  // Refuse a loop: the blocker must not already depend on this item, directly or indirectly.
  const queue = [blocker];
  const seen = new Set<number>();
  while (queue.length) {
    const n = queue.pop()!;
    if (n === num) {
      redirect(`${path(orgId, repo, num)}?m=${encodeURIComponent(`F-${blocker} already depends on F-${num}.`)}`);
    }
    if (seen.has(n)) continue;
    seen.add(n);
    queue.push(...all.filter((d) => d.feature_num === n).map((d) => d.blocker_num));
  }
  const { error } = await db.from("dependencies").upsert({ org_id: orgId, feature_num: num, blocker_num: blocker });
  finish(orgId, repo, num, error);
}

export async function removeBlocker(orgId: string, repo: string, num: number, blocker: number) {
  await check(orgId, repo, num);
  const { error } = await adminDb().from("dependencies").delete()
    .eq("org_id", orgId).eq("feature_num", num).eq("blocker_num", blocker);
  finish(orgId, repo, num, error);
}
