import { requireUser, roleIn } from "@/lib/db";

export async function hasRole(orgId: string, roles: string[]) {
  const user = await requireUser();
  const role = await roleIn(orgId, user.id);
  return { user, ok: !!role && roles.includes(role) };
}
