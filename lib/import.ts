import { adminDb } from "@/lib/db";
import { featureRef } from "@/lib/feature-ref";

type Gh = (path: string) => Promise<any>;

// Copies recent history when a repository is connected: the last 100 commits on the
// default branch, the last 100 pull requests, and the commits of open pull requests.
export async function importHistory(gh: Gh, orgId: string, repoId: number, fullName: string, branch: string) {
  const list = async (path: string) => {
    const data = await gh(`/repos/${fullName}${path}`);
    if (Array.isArray(data)) return data;
    if (data.message === "Git Repository is empty.") return [];
    throw new Error(`GitHub: ${data.message}`);
  };
  const commitRow = (c: any, on: string) => ({
    org_id: orgId, github_id: repoId, sha: c.sha, branch: on,
    message: c.commit.message, author: c.commit.author?.name, committed_at: c.commit.author?.date,
    feature_ref: featureRef(on, c.commit.message),
  });

  const prs = await list("/pulls?state=all&sort=updated&direction=desc&per_page=100");
  const commits = new Map<string, ReturnType<typeof commitRow>>();
  for (const c of await list(`/commits?sha=${encodeURIComponent(branch)}&per_page=100`)) {
    commits.set(c.sha, commitRow(c, branch));
  }
  for (const pr of prs.filter((p) => p.state === "open").slice(0, 20)) {
    for (const c of await list(`/pulls/${pr.number}/commits?per_page=100`)) {
      if (!commits.has(c.sha)) commits.set(c.sha, commitRow(c, pr.head.ref));
    }
  }

  const db = adminDb();
  if (commits.size) {
    const { error } = await db.from("commits").upsert([...commits.values()], { ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  if (prs.length) {
    const { error } = await db.from("pull_requests").upsert(prs.map((p) => ({
      org_id: orgId, github_id: repoId, number: p.number, title: p.title, summary: p.body,
      state: p.merged_at ? "merged" : p.state, branch: p.head.ref, head_sha: p.head.sha,
      feature_ref: featureRef(p.head.ref, p.title),
    })));
    if (error) throw new Error(error.message);
  }
  return `Imported ${commits.size} commits and ${prs.length} pull requests.`;
}
