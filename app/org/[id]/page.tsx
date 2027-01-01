import { randomUUID } from "crypto";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import ConfirmButton from "@/app/confirm-button";
import RepoMenu from "@/app/repo-menu";
import { requireAdmin, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";
import { disconnectRepo } from "./settings/team";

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
      </header>
      {m && <p className="notice" role="status">{m}</p>}
      <div className={isAdmin ? "repo-layout" : undefined}>
        <div>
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
                </Link>
                {isAdmin && (
                  <RepoMenu label={`Options for ${r.full_name}`}>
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
        </div>

        {isAdmin && (
          <aside className="panel">
            <h2>Connect repository</h2>
            <p className="muted">
              First{" "}
              <a href={`https://github.com/apps/${process.env.GITHUB_APP_SLUG}/installations/new`} target="_blank">
                install the GitHub App
              </a>{" "}
              on it.
            </p>
            <form action={connectRepo.bind(null, id)}>
              <label className="field"><span>Repository</span>
                <input name="repo" placeholder="owner/repository" required />
              </label>
              <button className="block">Connect</button>
            </form>
          </aside>
        )}
      </div>
    </>
  );
}
