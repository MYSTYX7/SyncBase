import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

// Acts as the signed-in user, so row level security applies.
export async function userDb() {
  const store = await cookies();
  return createServerClient(url(), process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!, {
    cookies: {
      getAll: () => store.getAll(),
      setAll: (list) => {
        try {
          list.forEach((c) => store.set(c.name, c.value, c.options));
        } catch {} // pages cannot set cookies; proxy.ts refreshes them
      },
    },
  });
}

// Bypasses row level security. Server only, after checking permissions.
export const adminDb = () => createClient(url(), process.env.SUPABASE_SERVICE_ROLE_KEY!);

export async function requireUser() {
  const { data } = await (await userDb()).auth.getUser();
  if (!data.user) redirect("/login");
  return data.user;
}

export async function requireAdmin(orgId: string) {
  const user = await requireUser();
  const { data } = await (await userDb())
    .from("memberships").select("role")
    .eq("org_id", orgId).eq("user_id", user.id).maybeSingle();
  if (data?.role !== "admin") throw new Error("Admins only");
  return user;
}
