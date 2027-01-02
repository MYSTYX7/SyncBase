import { notFound } from "next/navigation";
import Shell from "@/app/shell";
import { requireUser, userDb } from "@/lib/db";
import { getAccount } from "@/lib/account";

export default async function OrgLayout({ children, params }: {
  children: React.ReactNode; params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const user = await requireUser();
  const github = await getAccount(user.id);
  const db = await userDb();
  const { data: org } = await db.from("organizations").select().eq("id", id).maybeSingle();
  if (!org) notFound();
  const { data: repos } = await db.from("repositories").select("github_id, full_name").eq("org_id", id);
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
