import { notFound } from "next/navigation";
import Logo from "@/app/logo";
import RoadmapView from "@/app/roadmap-view";
import { adminDb } from "@/lib/db";
import { loadWork } from "@/lib/work";

export const metadata = { title: "Roadmap", robots: { index: false, follow: false } };

// Public and read-only. The unguessable token is the permission; only feature titles are shown.
export default async function Shared({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(token)) notFound();
  const db = adminDb();
  const { data: s } = await db.from("shares").select().eq("token", token).maybeSingle();
  if (!s) notFound();
  const [work, releases, sprint, repo] = await Promise.all([
    loadWork(s.org_id, s.github_id, db),
    db.from("releases").select().eq("org_id", s.org_id).eq("github_id", s.github_id).not("released_on", "is", null),
    db.from("sprints").select("id").eq("org_id", s.org_id).eq("github_id", s.github_id).eq("state", "active").maybeSingle(),
    db.from("repositories").select("full_name").eq("org_id", s.org_id).eq("github_id", s.github_id).maybeSingle(),
  ]);
  if (!repo.data) notFound();
  return (
    <main className="public">
      <Logo />
      <h1>{repo.data.full_name.split("/")[1]} roadmap</h1>
      <RoadmapView work={work.filter((f) => f.type === "feature")} releases={releases.data ?? []} activeSprint={sprint.data?.id} />
    </main>
  );
}
