"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { adminDb, requireAdmin, requireUser } from "@/lib/db";
import { sendMail } from "@/lib/mail";

const roles = ["admin", "pm", "engineer", "viewer"];

function done(orgId: string, message: string): never {
  revalidatePath(`/org/${orgId}`, "layout");
  redirect(`/org/${orgId}/settings?m=${encodeURIComponent(message)}`);
}

// An organization must always keep at least one admin.
async function member(orgId: string, userId: string) {
  const { data, error } = await adminDb().from("memberships").select("user_id, email, role").eq("org_id", orgId);
  if (error) throw new Error(error.message);
  const target = data.find((x) => x.user_id === userId);
  const lastAdmin = target?.role === "admin" && data.filter((x) => x.role === "admin").length === 1;
  return { target, lastAdmin };
}

export async function invite(orgId: string, form: FormData) {
  await requireAdmin(orgId);
  const email = String(form.get("email")).trim().toLowerCase();
  const role = String(form.get("role"));
  if (!roles.includes(role)) throw new Error("Unknown role");
  const db = adminDb();
  const { data: members } = await db.from("memberships").select("email").eq("org_id", orgId);
  if (members?.some((x) => x.email.toLowerCase() === email)) {
    done(orgId, `${email} is already in the team. Change their role in the list.`);
  }
  const { error } = await db.from("invites").upsert({ org_id: orgId, email, role });
  if (error) throw new Error(error.message);
  const { data: org } = await db.from("organizations").select("name").eq("id", orgId).single();
  after(() => sendMail(
    [email],
    `You are invited to ${org?.name} on BuildWise`,
    `You have been invited to join ${org?.name} as ${role}.\n\n` +
      `Sign in with this email address (${email}):\n${process.env.NEXT_PUBLIC_SITE_URL}/login`,
  ));
  done(orgId, process.env.SMTP_PASS
    ? `Invited ${email}. An email is on its way.`
    : `Invited ${email}. Send them the app link; they must sign in with this email.`);
}

export async function cancelInvite(orgId: string, email: string) {
  await requireAdmin(orgId);
  const { error } = await adminDb().from("invites").delete().eq("org_id", orgId).eq("email", email);
  if (error) throw new Error(error.message);
  done(orgId, `Invite for ${email} cancelled.`);
}

export async function changeRole(orgId: string, userId: string, form: FormData) {
  await requireAdmin(orgId);
  const role = String(form.get("role"));
  if (!roles.includes(role)) throw new Error("Unknown role");
  const { target, lastAdmin } = await member(orgId, userId);
  if (!target) done(orgId, "That person is no longer in the team.");
  if (lastAdmin && role !== "admin") done(orgId, "Make someone else an admin first.");
  const { error } = await adminDb().from("memberships").update({ role })
    .eq("org_id", orgId).eq("user_id", userId);
  if (error) throw new Error(error.message);
  done(orgId, `${target.email} is now ${role}.`);
}

export async function removeMember(orgId: string, userId: string) {
  const me = await requireAdmin(orgId);
  const { target, lastAdmin } = await member(orgId, userId);
  if (!target) done(orgId, "That person is no longer in the team.");
  if (lastAdmin) done(orgId, "Make someone else an admin first.");
  const db = adminDb();
  // Drop any invite too, so they cannot rejoin with it.
  for (const q of [
    db.from("invites").delete().eq("org_id", orgId).eq("email", target.email.toLowerCase()),
    db.from("features").update({ owner: null }).eq("org_id", orgId).eq("owner", target.email),
    db.from("memberships").delete().eq("org_id", orgId).eq("user_id", userId),
  ]) {
    const { error } = await q;
    if (error) throw new Error(error.message);
  }
  if (userId === me.id) redirect("/");
  done(orgId, `${target.email} was removed.`);
}

// Commits and pull requests go with the repository (database cascade). Features stay.
export async function disconnectRepo(orgId: string, githubId: number) {
  await requireAdmin(orgId);
  const { error } = await adminDb().from("repositories").delete().eq("org_id", orgId).eq("github_id", githubId);
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}`, "layout");
  redirect(`/org/${orgId}?m=${encodeURIComponent("Repository removed.")}`);
}

// Each member chooses for themselves.
export async function setAlerts(orgId: string, on: boolean) {
  const user = await requireUser();
  const { error } = await adminDb().from("memberships").update({ email_alerts: on })
    .eq("org_id", orgId).eq("user_id", user.id);
  if (error) throw new Error(error.message);
  done(orgId, on ? "Email alerts are on." : "Email alerts are off.");
}
