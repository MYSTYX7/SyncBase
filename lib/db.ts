import { createServerClient } from "@supabase/ssr";
import { createClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

const url = () => process.env.NEXT_PUBLIC_SUPABASE_URL!;

// Acts as the signed-in user, so row level security applies.
export const userDb = cache(async () => {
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
});

// Bypasses row level security. Server only, after checking permissions.
export const adminDb = () => createClient(url(), process.env.SUPABASE_SERVICE_ROLE_KEY!);

// Who is signed in, looked up once per request. getClaims checks the token's signature here
// instead of asking Supabase each time (when the project uses asymmetric JWT signing keys).
export const currentUser = cache(async () => {
  const { data } = await (await userDb()).auth.getClaims();
  const c = data?.claims;
  return c ? { id: c.sub, email: c.email as string | undefined, user_metadata: c.user_metadata ?? {} } : null;
});

export async function requireUser() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return user;
}

export const roleIn = cache(async (orgId: string, userId: string) => {
  const { data } = await (await userDb())
    .from("memberships").select("role")
    .eq("org_id", orgId).eq("user_id", userId).maybeSingle();
  return data?.role as string | undefined;
});

export async function requireAdmin(orgId: string) {
  const user = await requireUser();
  if (await roleIn(orgId, user.id) !== "admin") throw new Error("Admins only");
  return user;
}
