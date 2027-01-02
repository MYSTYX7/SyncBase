import { randomUUID } from "crypto";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import ConfirmButton from "@/app/confirm-button";
import RepoMenu from "@/app/repo-menu";
import ConnectRepo from "@/app/connect-repo";
import { revalidatePath } from "next/cache";
import { importIssues } from "@/lib/sync";
import { adminDb, requireAdmin, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";
import { disconnectRepo } from "../settings/team";

async function connectRepo(orgId: string, form: FormData) {
  "use server";
  await requireAdmin(orgId);
  const state = randomUUID();
  const repo = String(form.get("repo")).trim();
  (await cookies()).set("gh", JSON.stringify({ state, orgId, repo }), {
    httpOnly: true, sameSite: "lax", maxAge: 600,
    secure: process.env.NODE_ENV === "production",
  });
  redirect(`https://github.com/login/oauth/authorize?client_id=${process.env.GITHUB_CLIENT_ID}&state=${state}`);
}

async function setSync(orgId: string, repo: number, on: boolean) {
  "use server";
  await requireAdmin(orgId);
  const { error } = await adminDb().from("repositories").update({ sync_issues: on })
    .eq("org_id", orgId).eq("github_id", repo);
  if (error) throw new Error(error.message);
  let message = on ? "Issue sync is on." : "Issue sync is off.";
  if (on) {
    try {
      message += ` Imported ${await importIssues(orgId, repo)} open issues.`;
    } catch (e) {
      console.error(e);
      message += " Importing open issues failed. Turn sync off and on to retry.";
    }
  }
  revalidatePath(`/org/${orgId}`, "layout");
  redirect(`/org/${orgId}/repos?m=${encodeURIComponent(message)}`);
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> };

export default async function Repos({ params, searchParams }: Props) {
  const { id } = await params;
  const { m } = await searchParams;
  const db = await userDb();
  const [{ ok: isAdmin }, { data: repos }] = await Promise.all([
    hasRole(id, ["admin"]),
    db.from("repositories").select().eq("org_id", id).order("full_name"),
  ]);

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Repositories</h1>
          <p className="muted">{repos?.length ?? 0} connected</p>
        </div>
        {isAdmin && (
          <ConnectRepo action={connectRepo.bind(null, id)}
            appUrl={`https://github.com/apps/${process.env.GITHUB_APP_SLUG}/installations/new`} />
        )}
      </header>
      {m && <p className="notice" role="status">{m}</p>}
          {!repos?.length && (
            <p className="muted empty">
              {isAdmin ? "No repositories yet. Connect your first one." : "No repositories yet. Ask an admin to connect one."}
            </p>
          )}
          <div className="repos">
            {repos?.map((r) => (
              <div className="repo" key={r.github_id}>
                <Link href={`/org/${id}/r/${r.github_id}`}>
                  <span className="muted">{r.full_name.split("/")[0]}</span>
                  <strong>{r.full_name.split("/")[1]}</strong>
                  {r.sync_issues && <span className="muted">Issue sync on</span>}
                </Link>
                {isAdmin && (
                  <RepoMenu label={`Options for ${r.full_name}`}>
                    <form action={setSync.bind(null, id, r.github_id, !r.sync_issues)}>
                      <ConfirmButton danger={false} message={r.sync_issues
                        ? "Stop syncing issues? Existing items and issues are kept."
                        : "Open issues become work items, and new items become issues. Closing or editing either one updates the other. On a public repository, anyone can open an issue."}>
                        {r.sync_issues ? "Turn off issue sync" : "Turn on issue sync"}
                      </ConfirmButton>
                    </form>
                    <form action={disconnectRepo.bind(null, id, r.github_id)}>
                      <ConfirmButton message={`Remove ${r.full_name}? Its commits and pull requests are removed from BuildWise. Work items and comments are kept and return if you reconnect.`}>
                        Remove repository
                      </ConfirmButton>
                    </form>
                  </RepoMenu>
                )}
              </div>
            ))}
          </div>
    </>
  );
}
