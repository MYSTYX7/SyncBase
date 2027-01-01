import { redirect } from "next/navigation";
import { userDb } from "@/lib/db";

async function sendLink(form: FormData) {
  "use server";
  const { error } = await (await userDb()).auth.signInWithOtp({
    email: String(form.get("email")),
    options: { emailRedirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback` },
  });
  redirect(error ? "/login?m=Could not send the link. Try again later." : "/login?m=Check your email.");
}

async function signInWith(provider: "google" | "github") {
  "use server";
  const { data, error } = await (await userDb()).auth.signInWithOAuth({
    provider,
    options: { redirectTo: `${process.env.NEXT_PUBLIC_SITE_URL}/auth/callback` },
  });
  redirect(error ? "/login?m=Could not start sign in. Try again." : data.url);
}

export default async function Login({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  return (
    <div className="plain">
      <h1>Sign in to BuildWise</h1>
      <form action={signInWith.bind(null, "github")}>
        <button className="ghost wide">Continue with GitHub</button>
      </form>
      <form action={signInWith.bind(null, "google")}>
        <button className="ghost wide">Continue with Google</button>
      </form>
      <p className="muted">or</p>
      <form action={sendLink}>
      <input name="email" type="email" placeholder="you@company.com" required />{" "}
      <button>Email me a login link</button>
      </form>
      <p>{m}</p>
    </div>
  );
}
