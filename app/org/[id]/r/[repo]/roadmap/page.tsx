import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import ConfirmButton from "@/app/confirm-button";
import CopyButton from "@/app/copy-button";
import RoadmapView from "@/app/roadmap-view";
import SubmitButton from "@/app/submit-button";
import { adminDb, requireAdmin, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";
import { loadWork } from "@/lib/work";

async function share(orgId: string, repo: string, on: boolean) {
  "use server";
  await requireAdmin(orgId);
  const db = adminDb();
  const { error } = on
    ? await db.from("shares").insert({ org_id: orgId, github_id: Number(repo) })
    : await db.from("shares").delete().eq("org_id", orgId).eq("github_id", repo);
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}/roadmap`);
}

export default async function Roadmap({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const [{ ok: admin }, work, releases, sprint, link, head] = await Promise.all([
    hasRole(id, ["admin"]),
    loadWork(id, repo),
    db.from("releases").select().eq("org_id", id).eq("github_id", repo),
    db.from("sprints").select("id").eq("org_id", id).eq("github_id", repo).eq("state", "active").maybeSingle(),
    db.from("shares").select("token").eq("org_id", id).eq("github_id", repo).maybeSingle(),
    headers(),
  ]);
  if (releases.error) throw new Error(releases.error.message);
  const host = head.get("host") ?? "";
  const url = link.data && `${host.startsWith("localhost") ? "http" : "https"}://${host}/share/${link.data.token}`;

  return (
    <>
      <header className="page-head">
        <div><h1>Roadmap</h1><p className="muted">Built from your board, sprints, milestones and releases.</p></div>
        {url && <CopyButton text={url}>Copy public link</CopyButton>}
      </header>
      {admin && (
        <section className="panel row">
          <span className="who">
            {url ? <>Anyone with <a href={url} target="_blank">this link</a> can read feature titles and published releases.</>
              : "Share a read-only page with customers or stakeholders. Bugs, tasks and people are left out."}
          </span>
          <form action={share.bind(null, id, repo, !url)}>
            {url
              ? <ConfirmButton message="Turn off the public link? The current address stops working.">Turn off link</ConfirmButton>
              : <SubmitButton>Create public link</SubmitButton>}
          </form>
        </section>
      )}
      <RoadmapView work={work} releases={releases.data ?? []} activeSprint={sprint.data?.id}
        base={`/org/${id}/r/${repo}`} />
    </>
  );
}
