import { adminDb, currentUser, userDb } from "@/lib/db";

// Counts updates from others since the last visit, per repository.
// Pass a repository to mark its updates as read first.
// A route rather than a server action: actions run one at a time and would delay the user's clicks.
export async function POST(req: Request) {
  const user = await currentUser();
  if (!user) return new Response(null, { status: 401 });
  const { orgId, markRepo } = (await req.json()) as { orgId: string; markRepo?: string };
  const db = await userDb(); // row level security limits this to the user's organizations
  if (markRepo) {
    const { data: repo } = await db.from("repositories").select("github_id")
      .eq("org_id", orgId).eq("github_id", markRepo).maybeSingle();
    if (repo) {
      await adminDb().from("seen").upsert({
        org_id: orgId, github_id: repo.github_id, user_id: user.id, seen_at: new Date().toISOString(),
      });
    }
  }
  // Someone who has never opened Updates sees the last week as unread.
  const weekAgo = Date.now() - 7 * 86400000;
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [{ data: events }, { data: seen }] = await Promise.all([
    db.from("events").select("github_id, actor, created_at").eq("org_id", orgId)
      .gt("created_at", since).order("created_at", { ascending: false }).limit(500),
    db.from("seen").select("github_id, seen_at").eq("org_id", orgId).eq("user_id", user.id),
  ]);
  const counts: Record<string, number> = {};
  for (const e of events ?? []) {
    const last = seen?.find((s) => s.github_id === e.github_id)?.seen_at;
    if (e.actor !== user.email && Date.parse(e.created_at) > (last ? Date.parse(last) : weekAgo)) {
      counts[e.github_id] = (counts[e.github_id] ?? 0) + 1;
    }
  }
  return Response.json(counts);
}
