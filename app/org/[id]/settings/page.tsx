import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { adminDb, requireAdmin, requireUser, userDb } from "@/lib/db";

async function invite(orgId: string, form: FormData) {
  "use server";
  await requireAdmin(orgId);
  const { error } = await adminDb().from("invites").upsert({
    org_id: orgId,
    email: String(form.get("email")).trim().toLowerCase(),
    role: String(form.get("role")),
  });
  if (error) throw error;
  revalidatePath(`/org/${orgId}/settings`);
}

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

export default async function Settings({ params, searchParams }: Props) {
  const { id } = await params;
  const { m } = await searchParams;
  const user = await requireUser();
  const { data: members } = await (await userDb()).from("memberships").select().eq("org_id", id);
  const isAdmin = members?.some((x) => x.user_id === user.id && x.role === "admin");

  return (
    <>
      <h1>Settings</h1>
      <p>{m}</p>

      <h2>Team</h2>
      <ul className="list">
        {members?.map((x) => <li key={x.user_id}><span className="tag">{x.role}</span>{x.email}</li>)}
      </ul>
      {isAdmin && (
        <>
          <form action={invite.bind(null, id)}>
            <input name="email" type="email" placeholder="teammate@company.com" required />{" "}
            <select name="role" defaultValue="engineer">
              <option value="admin">Admin</option>
              <option value="pm">PM</option>
              <option value="engineer">Engineer</option>
              <option value="viewer">Viewer</option>
            </select>{" "}
            <button>Invite</button>
          </form>

          <h2>Connect a repository</h2>
          <p>
            1. <a href={`https://github.com/apps/${process.env.GITHUB_APP_SLUG}/installations/new`} target="_blank">
              Install the GitHub App
            </a> on the repository. 2. Connect it here:
          </p>
          <form action={connectRepo.bind(null, id)}>
            <input name="repo" placeholder="owner/repository" required />{" "}
            <button>Connect</button>
          </form>
        </>
      )}
    </>
  );
}
