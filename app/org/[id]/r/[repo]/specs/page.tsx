import Link from "next/link";
import { redirect } from "next/navigation";
import DialogButton from "@/app/dialog-button";
import SubmitButton from "@/app/submit-button";
import TimeAgo from "@/app/time-ago";
import { adminDb, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";

const writers = ["admin", "pm", "engineer"];

async function create(orgId: string, repo: string, form: FormData) {
  "use server";
  const { user, ok } = await hasRole(orgId, writers);
  if (!ok) throw new Error("Viewers cannot add pages");
  const db = adminDb();
  const { data: linked } = await db.from("repositories").select("github_id")
    .eq("org_id", orgId).eq("github_id", repo).maybeSingle();
  if (!linked) throw new Error("Repository not connected");
  const { data, error } = await db.from("docs").insert({
    org_id: orgId, github_id: linked.github_id, title: String(form.get("title")).trim(),
    body: "## Problem\n\n## Proposal\n\n## Out of scope\n", updated_by: user.email,
  }).select("id").single();
  if (error) throw new Error(error.message);
  redirect(`/org/${orgId}/r/${repo}/specs/${data.id}?edit=1`);
}

export default async function Specs({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const [{ ok }, docs] = await Promise.all([
    hasRole(id, writers),
    db.from("docs").select("id, title, updated_by, updated_at").eq("org_id", id).eq("github_id", repo)
      .order("updated_at", { ascending: false }),
  ]);
  if (docs.error) throw new Error(docs.error.message);
  return (
    <>
      <header className="page-head">
        <div><h1>Specs</h1><p className="muted">Write down what to build, then link work items to it.</p></div>
        {ok && (
          <DialogButton label="New page" title="New spec page">
            <form action={create.bind(null, id, repo)}>
              <label className="field"><span>Title</span><input name="title" maxLength={120} placeholder="Billing and invoices" required /></label>
              <footer><SubmitButton>Create page</SubmitButton></footer>
            </form>
          </DialogButton>
        )}
      </header>
      {!docs.data?.length && <p className="muted empty">No spec pages yet.</p>}
      <ul className="list">
        {docs.data?.map((d) => (
          <li key={d.id}>
            <Link href={`/org/${id}/r/${repo}/specs/${d.id}`}><strong>{d.title}</strong></Link>
            <div className="muted">Updated <TimeAgo date={d.updated_at} /> by {d.updated_by.split("@")[0]}</div>
          </li>
        ))}
      </ul>
    </>
  );
}
