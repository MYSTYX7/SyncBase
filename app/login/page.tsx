import { redirect } from "next/navigation";
import { userDb } from "@/lib/db";
import Logo from "../logo";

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

const github = "M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.36-3.87-1.36-.52-1.33-1.28-1.68-1.28-1.68-1.04-.72.08-.7.08-.7 1.16.08 1.76 1.19 1.76 1.19 1.03 1.76 2.7 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.29 1.19-3.1-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.84 1.19 3.1 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.500 5.65 18.35.5 12 .5z";

export default async function Login({ searchParams }: { searchParams: Promise<{ m?: string }> }) {
  const { m } = await searchParams;
  return (
    <div className="auth">
      <aside>
        <Logo />
        <div>
          <h2>Engineering and product, in sync.</h2>
          <ul>
            <li>See commits and pull requests as they happen</li>
            <li>Track every feature from idea to merge</li>
            <li>Send feedback straight to GitHub</li>
          </ul>
        </div>
        <p className="muted">Built for small startups.</p>
      </aside>
      <main>
        <div className="box">
          <Logo className="small" />
          <h1>Sign in to BuildWise</h1>
          <p className="muted">Choose how you want to continue.</p>
          {m && <p className="notice" role="status">{m}</p>}
          <form action={signInWith.bind(null, "github")}>
            <button className="ghost provider">
              <svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d={github} /></svg>
              Continue with GitHub
            </button>
          </form>
          <form action={signInWith.bind(null, "google")}>
            <button className="ghost provider">
              <svg viewBox="0 0 48 48" aria-hidden="true">
                <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
                <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
                <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24s.92 7.54 2.56 10.78l7.97-6.19z" />
                <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
              </svg>
              Continue with Google
            </button>
          </form>
          <p className="or">or</p>
          <form action={sendLink}>
            <label htmlFor="email">Work email</label>
            <input id="email" name="email" type="email" placeholder="you@company.com" autoComplete="email" required />
            <button className="cta">Email me a login link</button>
          </form>
        </div>
      </main>
    </div>
  );
}
