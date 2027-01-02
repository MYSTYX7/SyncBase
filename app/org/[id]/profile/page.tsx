import { randomUUID } from "crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import ConfirmButton from "@/app/confirm-button";
import SubmitButton from "@/app/submit-button";
import { signOut } from "@/app/actions";
import { adminDb, requireUser, userDb } from "@/lib/db";
import { getAccount, removeAccount } from "@/lib/account";

function back(orgId: string, message: string): never {
  revalidatePath(`/org/${orgId}`, "layout");
  redirect(`/org/${orgId}/profile?m=${encodeURIComponent(message)}`);
}

async function saveName(orgId: string, form: FormData) {
  "use server";
  await requireUser();
  const full_name = String(form.get("name")).trim().slice(0, 80);
  const db = await userDb();
  const { error } = await db.auth.updateUser({ data: { full_name } });
  if (error) throw new Error(error.message);
  await db.auth.refreshSession(); // puts the new name into the session token
  back(orgId, "Profile saved.");
}

async function connectGitHub(orgId: string) {
  "use server";
  const user = await requireUser();
  const state = randomUUID();
  (await cookies()).set("gh", JSON.stringify({ state, orgId, userId: user.id }), {
    httpOnly: true, sameSite: "lax", maxAge: 600, secure: process.env.NODE_ENV === "production",
  });
  redirect(`https://github.com/login/oauth/authorize?client_id=${process.env.GITHUB_CLIENT_ID}&state=${state}`);
}

async function disconnectGitHub(orgId: string) {
  "use server";
  const user = await requireUser();
  await removeAccount(user.id);
  back(orgId, "GitHub account disconnected.");
}

async function setAlerts(orgId: string, membershipOrg: string, on: boolean) {
  "use server";
  const user = await requireUser();
  const { error } = await adminDb().from("memberships").update({ email_alerts: on })
    .eq("org_id", membershipOrg).eq("user_id", user.id);
  if (error) throw new Error(error.message);
  back(orgId, on ? "Email alerts are on." : "Email alerts are off.");
}

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> };

export default async function Profile({ params, searchParams }: Props) {
  const { id } = await params;
  const { m } = await searchParams;
  const user = await requireUser();
  const db = await userDb();
  const [github, { data: mine }, { data: orgs }] = await Promise.all([
    getAccount(user.id),
    db.from("memberships").select().eq("user_id", user.id),
    db.from("organizations").select(),
  ]);
  const name: string = user.user_metadata?.full_name ?? "";
  const photo: string | undefined = github?.avatar_url ?? user.user_metadata?.avatar_url;

  return (
    <div className="narrow">
      <header className="profile-head">
        {photo ? <img className="avatar big-avatar" src={photo} alt="" referrerPolicy="no-referrer" />
          : <span className="avatar big-avatar">{(name || user.email || "?")[0].toUpperCase()}</span>}
        <div><h1>{name || user.email?.split("@")[0]}</h1><p className="muted">{user.email}</p></div>
      </header>
      {m && <p className="notice" role="status">{m}</p>}

      <section className="panel">
        <h2>Profile</h2>
        <form action={saveName.bind(null, id)} className="toolbar">
          <label className="field grow"><span>Display name</span><input name="name" defaultValue={name} maxLength={80} placeholder="Your name" required /></label>
          <SubmitButton>Save</SubmitButton>
        </form>
      </section>

      <section className="panel">
        <h2>GitHub account</h2>
        {github ? (
          <div className="row">
            <span className="who">Connected as <a href={`https://github.com/${github.login}`} target="_blank">@{github.login}</a></span>
            <form action={disconnectGitHub.bind(null, id)}>
              <ConfirmButton message="Disconnect your GitHub account? Your comments will be posted by the BuildWise app again.">Disconnect</ConfirmButton>
            </form>
          </div>
        ) : (
          <form action={connectGitHub.bind(null, id)}><SubmitButton>Connect GitHub</SubmitButton></form>
        )}
        <p className="muted">When connected, your comments appear on GitHub under your own name.</p>
      </section>

      <section className="panel">
        <h2>Organizations and email alerts</h2>
        <ul className="rows">
          {mine?.map((x) => (
            <li key={x.org_id}>
              <span className="who">{orgs?.find((o) => o.id === x.org_id)?.name}</span>
              <span className="tag">{x.role === "pm" ? "PM" : x.role}</span>
              <form action={setAlerts.bind(null, id, x.org_id, !x.email_alerts)}>
                <button className={`switch${x.email_alerts ? " on" : ""}`} role="switch" aria-checked={x.email_alerts}
                  aria-label="Email alerts"><i /></button>
              </form>
            </li>
          ))}
        </ul>
        <p className="muted">Alerts cover comments, change requests, GitHub replies and pull requests.</p>
      </section>

      <form action={signOut}><button className="ghost">Sign out</button></form>
    </div>
  );
}
