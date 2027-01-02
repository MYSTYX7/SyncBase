import { adminDb } from "@/lib/db";
import { createIssue, openIssues, repoToken, updateIssue } from "@/lib/github";
import { addFeature } from "@/lib/new-feature";

// Titles of issues that BuildWise creates start with the item number.
export const ownTitle = /^F-\d+:\s*/i;

export const issueFields = (i: { title: string; body: string | null; labels?: { name: string }[] }) => ({
  title: i.title.replace(ownTitle, "").slice(0, 120) || "Untitled",
  description: (i.body ?? "").replace(/\r\n/g, "\n").slice(0, 20000),
  type: i.labels?.some((l) => l.name.toLowerCase() === "bug") ? "bug" : "feature",
});

type Part = "title" | "body" | "state";

// Sends a work item to its GitHub issue when the repository has issue sync on.
// A failure is shown in Updates and never blocks the change in BuildWise.
export async function pushIssue(orgId: string, num: number, parts: Part[], state?: "closed") {
  const db = adminDb();
  const { data: f } = await db.from("features").select().eq("org_id", orgId).eq("num", num).maybeSingle();
  if (!f) return;
  const { data: r } = await db.from("repositories").select()
    .eq("org_id", orgId).eq("github_id", f.github_id).maybeSingle();
  if (!r?.sync_issues) return;
  try {
    const token = await repoToken(r.installation_id, r.github_id);
    const all = { title: `F-${num}: ${f.title}`, body: f.description, state: state ?? (f.done ? "closed" : "open") };
    if (f.issue_number) {
      await updateIssue(token, r.full_name, f.issue_number, Object.fromEntries(parts.map((p) => [p, all[p]])));
    } else if (!state) {
      const { number } = await createIssue(token, r.full_name, all.title, all.body);
      await db.from("features").update({ issue_number: number }).eq("org_id", orgId).eq("num", num);
      if (f.done) await updateIssue(token, r.full_name, number, { state: "closed" });
    }
  } catch (e) {
    console.error(e);
    await db.from("events").insert({
      org_id: orgId, github_id: r.github_id, key: `unsynced-${Date.now()}`, feature_num: num,
      message: `F-${num} could not be synced to its GitHub issue`,
    });
  }
}

// Brings in the open issues that are not work items yet (the newest 100).
export async function importIssues(orgId: string, repoId: number) {
  const db = adminDb();
  const { data: r } = await db.from("repositories").select().eq("org_id", orgId).eq("github_id", repoId).single();
  const token = await repoToken(r.installation_id, r.github_id);
  const { data: linked } = await db.from("features").select("issue_number")
    .eq("org_id", orgId).eq("github_id", repoId);
  const known = new Set(linked?.map((f) => f.issue_number));
  const fresh = (await openIssues(token, r.full_name))
    .filter((i) => !i.pull_request && !known.has(i.number) && !ownTitle.test(i.title));
  for (const i of fresh.reverse()) {
    await addFeature(orgId, repoId, { ...issueFields(i), issue_number: i.number }, "GitHub");
  }
  return fresh.length;
}
