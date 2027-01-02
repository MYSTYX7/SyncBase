import { notFound } from "next/navigation";
import Shell from "@/app/shell";
import { requireUser, userDb } from "@/lib/db";
import { getAccount } from "@/lib/account";

export default async function OrgLayout({ children, params }: {
  children: React.ReactNode; params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser();
  const db = await userDb();
  const [github, { data: org }, { data: repos }] = await Promise.all([
    getAccount(user.id),
    db.from("organizations").select().eq("id", id).maybeSingle(),
    db.from("repositories").select("github_id, full_name").eq("org_id", id),
  ]);
  if (!org) notFound();
  return (
    <Shell orgId={id} orgName={org.name}
      me={{
        name: user.user_metadata?.full_name || github?.name || user.email?.split("@")[0] || "You",
        email: user.email ?? "",
        photo: github?.avatar_url ?? user.user_metadata?.avatar_url,
      }}
      repos={(repos ?? []).map((r) => ({ id: String(r.github_id), name: r.full_name }))}>
      {children}
    </Shell>
  );
}
