import { NextResponse, type NextRequest } from "next/server";
import { adminDb, requireAdmin } from "@/lib/db";
import { importHistory } from "@/lib/import";

// Connects a repository only if the signed-in GitHub user is an admin of it.
export async function GET(req: NextRequest) {
  const saved = JSON.parse(req.cookies.get("gh")?.value ?? "null");
  const code = req.nextUrl.searchParams.get("code");
  if (!saved || !code || req.nextUrl.searchParams.get("state") !== saved.state) {
    return new NextResponse("Connection expired. Go back and try again.", { status: 400 });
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

  const url = new URL(`/org/${saved.orgId}/settings`, process.env.NEXT_PUBLIC_SITE_URL);
  url.searchParams.set("m", message);
  const res = NextResponse.redirect(url);
  res.cookies.delete("gh");
  return res;
}
