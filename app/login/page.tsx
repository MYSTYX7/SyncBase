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

export default async function Login({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  return (
    <form action={sendLink} className="plain">
      <h1>Sign in to BuildWise</h1>
      <input name="email" type="email" placeholder="you@company.com" required />{" "}
      <button>Email me a login link</button>
      <p>{m}</p>
    </form>
  );
}
