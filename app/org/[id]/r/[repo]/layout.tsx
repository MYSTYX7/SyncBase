import { notFound } from "next/navigation";
import { userDb } from "@/lib/db";

export default async function RepoLayout({ children, params }: {
  children: React.ReactNode; params: Promise<{ id: string; repo: string }>;
}) {
  const { id, repo } = await params;
  const { data } = await (await userDb()).from("repositories").select("full_name")
    .eq("org_id", id).eq("github_id", repo).maybeSingle();
  if (!data) notFound();
  return children;
}
