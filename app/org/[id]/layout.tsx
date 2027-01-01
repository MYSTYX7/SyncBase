import { notFound } from "next/navigation";
import Shell from "@/app/shell";
import { requireUser, userDb } from "@/lib/db";

export default async function OrgLayout({ children, params }: {
  children: React.ReactNode; params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  await requireUser();
  const db = await userDb();
  const { data: org } = await db.from("organizations").select().eq("id", id).maybeSingle();
  if (!org) notFound();
  const { data: repos } = await db.from("repositories").select("github_id, full_name").eq("org_id", id);
  return (
    <Shell orgId={id} orgName={org.name}
      repos={(repos ?? []).map((r) => ({ id: String(r.github_id), name: r.full_name }))}>
      {children}
    </Shell>
  );
}
