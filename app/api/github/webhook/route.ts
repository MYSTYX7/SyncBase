import { createHmac, timingSafeEqual } from "crypto";
import { adminDb } from "@/lib/db";
import { featureRef } from "@/lib/feature-ref";
import { alertTeam } from "@/lib/mail";
import { after } from "next/server";

function signed(body: string, header: string | null) {
  const secret = process.env.GITHUB_WEBHOOK_SECRET;
  if (!secret || !header) return false;
  const expected = Buffer.from("sha256=" + createHmac("sha256", secret).update(body).digest("hex"));
  const got = Buffer.from(header);
  return got.length === expected.length && timingSafeEqual(got, expected);
}

function check({ error }: { error: unknown }) {
  if (error) throw error; // a 500 shows as a failed delivery on GitHub
}

export async function POST(req: Request) {
  const body = await req.text();
  if (!signed(body, req.headers.get("x-hub-signature-256"))) {
    return new Response("Bad signature", { status: 401 });
  }
  const event = req.headers.get("x-github-event");
  const p = JSON.parse(body);
  const db = adminDb();

  // Access removed on GitHub: delete what we hold.
  if (event === "installation" && p.action === "deleted") {
    check(await db.from("repositories").delete().eq("installation_id", p.installation.id));
  }
  if (event === "installation_repositories" && p.action === "removed") {
    const ids = p.repositories_removed.map((r: { id: number }) => r.id);
    check(await db.from("repositories").delete().eq("installation_id", p.installation.id).in("github_id", ids));
  }
  const reply = event === "issue_comment" && p.action === "created" && p.comment.user.type !== "Bot"
    && !String(p.comment.body).trimEnd().endsWith("<!-- buildwise -->");
  if (event !== "push" && event !== "pull_request" && !reply) return new Response("ok");

  const { data: links, error } = await db.from("repositories").select().eq("github_id", p.repository.id);
  check({ error });

  for (const { org_id, github_id } of links ?? []) {
    // The key stops a redelivered webhook from adding the same update twice.
    // Only a newly added row is returned, so a redelivery sends no second email.
    const note = async (key: string, num: number | null, message: string) => {
      const added = await db.from("events").upsert(
        { org_id, github_id, key, feature_num: num, message },
        { onConflict: "org_id,github_id,key", ignoreDuplicates: true },
      ).select("key");
      check(added);
      if (added.data?.length) after(() => alertTeam({ orgId: org_id, repo: github_id, num, message }));
    };
    if (event === "push" && p.ref.startsWith("refs/heads/") && p.commits.length) {
      const branch = p.ref.slice("refs/heads/".length);
      check(await db.from("commits").upsert(
        p.commits.map((c: { id: string; message: string; timestamp: string; author: { name: string } }) => ({
          org_id, github_id, branch,
          sha: c.id, message: c.message, author: c.author.name, committed_at: c.timestamp,
          feature_ref: featureRef(branch, c.message),
        })),
        { ignoreDuplicates: true },
      ));
    }
    if (reply) {
      const { data: f, error: e } = await db.from("features").select("num")
        .eq("org_id", org_id).eq("github_id", github_id).eq("issue_number", p.issue.number).maybeSingle();
      check({ error: e });
      if (f && p.comment.body) {
        check(await db.from("comments").upsert({
          org_id, feature_num: f.num, gh_comment_id: p.comment.id,
          author: `${p.comment.user.login} (GitHub)`, body: p.comment.body.slice(0, 4000),
        }, { onConflict: "org_id,gh_comment_id", ignoreDuplicates: true }));
        await note(`comment-${p.comment.id}`, f.num, `${p.comment.user.login} replied on GitHub`);
      }
    }
    if (event === "pull_request") {
      const pr = p.pull_request;
      check(await db.from("pull_requests").upsert({
        org_id, github_id, number: pr.number,
        title: pr.title, summary: pr.body,
        state: pr.merged ? "merged" : pr.state,
        branch: pr.head.ref,
        feature_ref: featureRef(pr.head.ref, pr.title),
      }));
      const what = p.action === "opened" ? "is ready for review"
        : p.action === "closed" ? (pr.merged ? "was merged" : "was closed without merging") : null;
      if (what) {
        const n = featureRef(pr.head.ref, pr.title);
        await note(`pr-${pr.number}-${p.action}`, n ? Number(n.slice(2)) : null, `"${pr.title}" ${what}`);
      }
      // New work on the pull request answers a "Request changes".
      const ref = featureRef(pr.head.ref, pr.title);
      const answered = ["opened", "reopened", "synchronize"].includes(p.action) || (p.action === "closed" && pr.merged);
      if (ref && answered) {
        check(await db.from("features").update({ rework: false })
          .eq("org_id", org_id).eq("github_id", github_id).eq("num", Number(ref.slice(2))));
      }
    }
  }
  return new Response("ok");
}
