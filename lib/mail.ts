import nodemailer from "nodemailer";
import { adminDb } from "@/lib/db";

// Does nothing until SMTP_USER and SMTP_PASS are set. A failed email never fails the action.
export async function sendMail(to: string[], subject: string, text: string) {
  const { SMTP_USER: user, SMTP_PASS: pass } = process.env;
  if (!user || !pass || !to.length) return;
  try {
    await nodemailer
      .createTransport({ host: "smtp.gmail.com", port: 465, secure: true, auth: { user, pass } })
      // Blind copy, so recipients do not see each other's addresses.
      .sendMail({ from: `BuildWise <${user}>`, ...(to.length === 1 ? { to: to[0] } : { bcc: to }), subject, text });
  } catch (e) {
    console.error("Email not sent", e);
  }
}

// Emails admins, PMs, the feature's owner, watchers and anyone mentioned, except whoever did it and anyone with alerts off.
// Change requests with no owner go to the engineers too.
export async function alertTeam(o: {
  orgId: string; repo: string | number; num: number | null; message: string;
  actor?: string; rework?: boolean; mentioned?: string[];
}) {
  const db = adminDb();
  const [{ data: members }, { data: f }, { data: watchers }] = await Promise.all([
    db.from("memberships").select("email, role, email_alerts").eq("org_id", o.orgId),
    db.from("features").select("title, owner").eq("org_id", o.orgId).eq("num", o.num ?? 0).maybeSingle(),
    db.from("watchers").select("email").eq("org_id", o.orgId).eq("feature_num", o.num ?? 0),
  ]);
  const to = (members ?? [])
    .filter((m) => m.email_alerts && m.email !== o.actor)
    .filter((m) => m.role === "admin" || m.role === "pm" || m.email === f?.owner
      || o.mentioned?.includes(m.email) || watchers?.some((w) => w.email === m.email)
      || (o.rework && !f?.owner && m.role === "engineer"))
    .map((m) => m.email);
  const page = f ? `features/${o.num}` : "updates";
  await sendMail(
    to,
    f ? `F-${o.num} ${f.title}: ${o.message}`.slice(0, 150) : o.message.slice(0, 150),
    `${o.message}\n\n${process.env.NEXT_PUBLIC_SITE_URL}/org/${o.orgId}/r/${o.repo}/${page}\n\n` +
      "You can turn these emails off on your BuildWise profile page.",
  );
}
