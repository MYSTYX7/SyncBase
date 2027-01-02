import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import ConfirmButton from "@/app/confirm-button";
import DocForm from "@/app/doc-form";
import Rich from "@/app/rich";
import TimeAgo from "@/app/time-ago";
import { adminDb, userDb } from "@/lib/db";
import { hasRole } from "@/lib/roles";

async function save(orgId: string, repo: string, doc: number, _: string, form: FormData) {
  "use server";
  const { user, ok } = await hasRole(orgId, ["admin", "pm", "engineer"]);
  if (!ok) return "Viewers cannot edit pages.";
  // Only saves over the version that was opened, so nobody's work is overwritten.
  const { data, error } = await adminDb().from("docs").update({
    title: String(form.get("title")).trim(), body: String(form.get("body")),
    updated_by: user.email, updated_at: new Date().toISOString(),
  }).eq("org_id", orgId).eq("github_id", repo).eq("id", doc).eq("updated_at", String(form.get("base"))).select("id");
  if (error) return error.message;
  if (!data.length) return "Someone else saved this page. Copy your text, reload, and add your changes again.";
  revalidatePath(`/org/${orgId}/r/${repo}/specs`, "layout");
  redirect(`/org/${orgId}/r/${repo}/specs/${doc}`);
}

async function remove(orgId: string, repo: string, doc: number) {
  "use server";
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
  const { error } = await adminDb().from("docs").delete().eq("org_id", orgId).eq("github_id", repo).eq("id", doc);
  if (error) throw new Error(error.message);
  redirect(`/org/${orgId}/r/${repo}/specs`);
}

type Props = { params: Promise<{ id: string; repo: string; doc: string }>; searchParams: Promise<{ edit?: string }> };

export default async function Spec({ params, searchParams }: Props) {
  const { id, repo, doc } = await params;
  const { edit } = await searchParams;
  const n = Number(doc);
  if (!Number.isInteger(n)) notFound();
  const db = await userDb();
  const [{ ok }, { ok: lead }, { data: d }, items] = await Promise.all([
    hasRole(id, ["admin", "pm", "engineer"]),
    hasRole(id, ["admin", "pm"]),
    db.from("docs").select().eq("org_id", id).eq("github_id", repo).eq("id", n).maybeSingle(),
    db.from("features").select("num, title").eq("org_id", id).eq("github_id", repo).eq("doc_id", n).order("num"),
  ]);
  if (!d) notFound();
  const base = `/org/${id}/r/${repo}`;
  return (
    <div className="narrow">
      <Link className="back" href={`${base}/specs`}>← Specs</Link>
      <header className="page-head">
        <div>
          <h1>{d.title}</h1>
          <p className="muted">Updated <TimeAgo date={d.updated_at} /> by {d.updated_by.split("@")[0]}</p>
        </div>
        {ok && <Link className="button ghost" href={`${base}/specs/${n}${edit ? "" : "?edit=1"}`}>{edit ? "Cancel" : "Edit"}</Link>}
      </header>
      {edit && ok ? <DocForm action={save.bind(null, id, repo, n)} title={d.title} body={d.body} base={d.updated_at} />
        : <section className="panel"><Rich text={d.body} base={base} /></section>}
      {!!items.data?.length && (
        <section className="panel">
          <h2>Linked work items</h2>
          <ul className="rows">
            {items.data.map((f) => (
              <li key={f.num}><Link className="tag ref" href={`${base}/features/${f.num}`}>F-{f.num}</Link><span className="who">{f.title}</span></li>
            ))}
          </ul>
        </section>
      )}
      {lead && (
        <form action={remove.bind(null, id, repo, n)}>
          <ConfirmButton message={`Delete "${d.title}"? This cannot be undone.`}>Delete page</ConfirmButton>
        </form>
      )}
    </div>
  );
}
