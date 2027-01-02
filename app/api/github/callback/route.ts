import { NextResponse, type NextRequest } from "next/server";
import { adminDb, requireAdmin, requireUser } from "@/lib/db";
import { exchange, saveAccount } from "@/lib/account";
import { importHistory } from "@/lib/import";

// Connects a repository only if the signed-in GitHub user is an admin of it.
export async function GET(req: NextRequest) {
  const saved = JSON.parse(req.cookies.get("gh")?.value ?? "null");
  const code = req.nextUrl.searchParams.get("code");
  if (!saved || !code || req.nextUrl.searchParams.get("state") !== saved.state) {
    return new NextResponse("Connection expired. Go back and try again.", { status: 400 });
  }
  // A person connecting their own GitHub account, from the profile page.
  if (saved.userId) {
    const user = await requireUser();
    let result = "GitHub account connected.";
    try {
      if (user.id !== saved.userId) throw new Error("Signed in as someone else");
      const own = await exchange({ code });
      if (!own.access_token) throw new Error(own.error ?? "No token");
      await saveAccount(user.id, own);
    } catch (e) {
      console.error(e);
      result = "Could not connect GitHub. Try again.";
    }
    const profile = new URL(`/org/${saved.orgId}/profile`, process.env.NEXT_PUBLIC_SITE_URL);
    profile.searchParams.set("m", result);
    const done = NextResponse.redirect(profile);
    done.cookies.delete("gh");
    return done;
  }
  await requireAdmin(saved.orgId);

  const token = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID,
      client_secret: process.env.GITHUB_CLIENT_SECRET,
      code,
    }),
  }).then((r) => r.json());

  const gh = (path: string) =>
    fetch(`https://api.github.com${path}`, {
      headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json" },
    }).then((r) => r.json());

  let message = "Repository not found. Install the app on it and check that you are its GitHub admin.";
  const { installations = [] } = await gh("/user/installations?per_page=100");
  search: for (const inst of installations) {
    for (let page = 1; ; page++) {
      const { repositories = [] } = await gh(
        `/user/installations/${inst.id}/repositories?per_page=100&page=${page}`,
      );
      const repo = repositories.find(
        (r: { full_name: string }) => r.full_name.toLowerCase() === saved.repo.toLowerCase(),
      );
      if (repo?.permissions?.admin) {
        const { error } = await adminDb().from("repositories").upsert({
          org_id: saved.orgId, github_id: repo.id, installation_id: inst.id, full_name: repo.full_name,
        });
        message = error ? "Could not save the repository." : "Repository connected.";
        if (!error) {
          try {
            message += " " + await importHistory(gh, saved.orgId, repo.id, repo.full_name, repo.default_branch);
          } catch (e) {
            console.error(e);
            message += " History import failed; connect it again to retry.";
          }
        }
        break search;
      }
      if (repositories.length < 100) break;
    }
  }

  const url = new URL(`/org/${saved.orgId}/repos`, process.env.NEXT_PUBLIC_SITE_URL);
  url.searchParams.set("m", message);
  const res = NextResponse.redirect(url);
  res.cookies.delete("gh");
  return res;
}
