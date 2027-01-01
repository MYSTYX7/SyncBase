import { requireUser, userDb } from "@/lib/db";

export async function hasRole(orgId: string, roles: string[]) {
  const user = await requireUser();
  const { data } = await (await userDb())
    .from("memberships").select("role")
    .eq("org_id", orgId).eq("user_id", user.id).maybeSingle();
  return { user, ok: !!data && roles.includes(data.role) };
}
