import Link from "next/link";
import Logo from "./logo";
import { signOut } from "./actions";
import SubmitButton from "./submit-button";
import { redirect } from "next/navigation";
import { adminDb, requireUser, userDb } from "@/lib/db";

async function createOrg(form: FormData) {
  "use server";
  const user = await requireUser();
  const db = adminDb();
  const { data: org, error } = await db
    .from("organizations").insert({ name: String(form.get("name")).trim() }).select().single();
  if (error) throw error;
  const { error: e2 } = await db
    .from("memberships").insert({ org_id: org.id, user_id: user.id, email: user.email, role: "admin" });
  if (e2) throw e2;
  redirect(`/org/${org.id}`);
}

export default async function Home() {
  const user = await requireUser();

  // Turn any invites for this confirmed email into memberships.
  if (user.email && user.email_confirmed_at) {
    const db = adminDb();
    const { data: invites } = await db.from("invites").select().eq("email", user.email);
    for (const i of invites ?? []) {
      await db.from("memberships").upsert(
        { org_id: i.org_id, user_id: user.id, email: user.email, role: i.role },
        { onConflict: "org_id,user_id", ignoreDuplicates: true },
      );
      await db.from("invites").delete().eq("org_id", i.org_id).eq("email", i.email);
    }
  }

  const { data: orgs } = await (await userDb()).from("organizations").select();
  return (
    <main className="plain">
      <Logo />
      <h1>Your organizations</h1>
      <ul>{orgs?.map((o) => <li key={o.id}><Link href={`/org/${o.id}`}>{o.name}</Link></li>)}</ul>
      <form action={createOrg}>
        <label className="field"><span>Organization name</span><input name="name" placeholder="Acme Labs" maxLength={80} required /></label>
        <SubmitButton>Create organization</SubmitButton>
      </form>
      <form action={signOut}><button className="link">Sign out ({user.email})</button></form>
    </main>
  );
}
