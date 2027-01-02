import { prHealth } from "@/lib/ci";
import { adminDb, userDb } from "@/lib/db";
import { dateIn, featureStatus } from "@/lib/feature-status";

export const types = { feature: "Feature", bug: "Bug", task: "Task" } as const;
export const priorities = { low: "Low", medium: "Medium", high: "High" } as const;
export const statuses = ["To do", "In progress", "In review", "Done"];

// Every work item of a repository with its status, finish date and open blockers.
// Signed-in pages read as the user; the shared roadmap passes its own client.
export async function loadWork(orgId: string, repo: string | number, client?: Awaited<ReturnType<typeof userDb>> | ReturnType<typeof adminDb>) {
  const db = (client ?? await userDb()) as Awaited<ReturnType<typeof userDb>>;
  const [features, prs, commits, deps, subtasks] = await Promise.all([
    db.from("features").select().eq("org_id", orgId).eq("github_id", repo)
      .order("rank", { nullsFirst: false }).order("num"),
    db.from("pull_requests").select("feature_ref, state, number, head_sha").eq("org_id", orgId).eq("github_id", repo),
    db.from("commits").select("feature_ref, committed_at").eq("org_id", orgId).eq("github_id", repo)
      .order("committed_at", { ascending: false }).limit(1000),
    db.from("dependencies").select().eq("org_id", orgId),
    db.from("subtasks").select("feature_num, done").eq("org_id", orgId),
  ]);
  if (features.error) throw new Error(features.error.message);

  const open = (prs.data ?? []).filter((p) => p.state === "open");
  const [checks, reviews] = open.length ? await Promise.all([
    db.from("checks").select("sha, name, state").eq("org_id", orgId).eq("github_id", repo)
      .in("sha", open.map((p) => p.head_sha).filter(Boolean)),
    db.from("reviews").select("number, reviewer, state").eq("org_id", orgId).eq("github_id", repo)
      .in("number", open.map((p) => p.number)),
  ]) : [{ data: [] }, { data: [] }];

  const today = dateIn(new Date());
  const items = (features.data ?? []).map((f) => {
    const ref = `F-${f.num}`;
    const states = (prs.data ?? []).filter((p) => p.feature_ref === ref).map((p) => p.state);
    const last: string | undefined = commits.data?.find((c) => c.feature_ref === ref)?.committed_at;
    const status = featureStatus(f, states, !!last);
    const done = status === "Done";
    const parts = (subtasks.data ?? []).filter((s) => s.feature_num === f.num);
    const health = open.filter((p) => p.feature_ref === ref)
      .map((p) => prHealth(p, checks.data ?? [], reviews.data ?? []));
    return {
      ...f, ref, status,
      ciFailed: health.some((h) => h.checks === "failure"),
      reviewChanges: health.some((h) => h.review === "changes"),
      finished: done ? dateIn((f.done && f.done_at) || last || f.created_at) : null,
      stale: !done && !!last && Date.now() - Date.parse(last) > 3 * 86400000,
      overdue: !done && !!f.due && f.due < today,
      parts: parts.length, partsDone: parts.filter((s) => s.done).length,
    };
  });
  return items.map((f) => ({
    ...f,
    blockers: (deps.data ?? []).filter((d) => d.feature_num === f.num)
      .flatMap((d) => items.filter((x) => x.num === d.blocker_num && x.status !== "Done").map((x) => x.ref)),
  }));
}
