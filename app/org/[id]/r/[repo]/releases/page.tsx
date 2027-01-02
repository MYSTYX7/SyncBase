import Link from "next/link";
import { revalidatePath } from "next/cache";
import ConfirmButton from "@/app/confirm-button";
import CopyButton from "@/app/copy-button";
import DialogButton from "@/app/dialog-button";
import SubmitButton from "@/app/submit-button";
import { adminDb, userDb } from "@/lib/db";
import { dateIn } from "@/lib/feature-status";
import { hasRole } from "@/lib/roles";
import { changelog, groups, type Release } from "@/lib/releases";
import { loadWork } from "@/lib/work";

async function lead(orgId: string) {
  if (!(await hasRole(orgId, ["admin", "pm"])).ok) throw new Error("Admins and PMs only");
}
function done(orgId: string, repo: string, error?: { message: string } | null) {
  if (error) throw new Error(error.message);
  revalidatePath(`/org/${orgId}/r/${repo}`, "layout");
}
const fields = (form: FormData) => ({
  version: String(form.get("version")).trim(),
  title: String(form.get("title")).trim().slice(0, 100),
  notes: String(form.get("notes")).trim().slice(0, 8000),
});

async function createRelease(orgId: string, repo: string, form: FormData) {
  "use server";
  await lead(orgId);
  const { error } = await adminDb().from("releases").insert({ ...fields(form), org_id: orgId, github_id: Number(repo) });
  done(orgId, repo, error);
}
async function editRelease(orgId: string, repo: string, release: number, form: FormData) {
  "use server";
  await lead(orgId);
  const { error } = await adminDb().from("releases").update(fields(form))
    .eq("org_id", orgId).eq("github_id", repo).eq("id", release);
  done(orgId, repo, error);
}
async function publish(orgId: string, repo: string, release: number, on: boolean) {
  "use server";
  await lead(orgId);
  const { error } = await adminDb().from("releases").update({ released_on: on ? dateIn(new Date()) : null })
    .eq("org_id", orgId).eq("github_id", repo).eq("id", release);
  done(orgId, repo, error);
}
async function addFinished(orgId: string, repo: string, release: number) {
  "use server";
  await lead(orgId);
  const db = adminDb();
  const { data } = await db.from("releases").select("id")
    .eq("org_id", orgId).eq("github_id", repo).eq("id", release).maybeSingle();
  if (!data) throw new Error("Unknown release");
  const nums = (await loadWork(orgId, repo)).filter((f) => f.status === "Done" && !f.release_id).map((f) => f.num);
  const { error } = await db.from("features").update({ release_id: release }).eq("org_id", orgId).in("num", nums);
  done(orgId, repo, error);
}
async function removeRelease(orgId: string, repo: string, release: number) {
  "use server";
  await lead(orgId);
  const { error } = await adminDb().from("releases").delete()
    .eq("org_id", orgId).eq("github_id", repo).eq("id", release);
  done(orgId, repo, error);
}

function ReleaseFields({ release }: { release?: Release }) {
  return (
    <div className="stack-form">
      <label className="field"><span>Version</span>
        <input name="version" defaultValue={release?.version} maxLength={30} placeholder="v1.2.0" required />
      </label>
      <label className="field"><span>Title</span>
        <input name="title" defaultValue={release?.title} maxLength={100} placeholder="Billing and dark mode" />
      </label>
      <label className="field"><span>Release notes</span>
        <textarea name="notes" rows={5} defaultValue={release?.notes} placeholder="What changed for your users?" />
      </label>
    </div>
  );
}

export default async function Releases({ params }: { params: Promise<{ id: string; repo: string }> }) {
  const { id, repo } = await params;
  const db = await userDb();
  const [{ ok }, releases, work] = await Promise.all([
    hasRole(id, ["admin", "pm"]),
    db.from("releases").select().eq("org_id", id).eq("github_id", repo).order("created_at", { ascending: false }),
    loadWork(id, repo),
  ]);
  if (releases.error) throw new Error(releases.error.message);
  const waiting = work.filter((f) => f.status === "Done" && !f.release_id).length;

  return (
    <>
      <header className="page-head">
        <div>
          <h1>Releases</h1>
          <p className="muted">{waiting} finished item{waiting === 1 ? "" : "s"} not in a release yet</p>
        </div>
        {ok && (
          <DialogButton label="New release" title="New release">
            <form action={createRelease.bind(null, id, repo)}>
              <ReleaseFields />
              <footer><SubmitButton>Create draft</SubmitButton></footer>
            </form>
          </DialogButton>
        )}
      </header>
      {!releases.data?.length && (
        <p className="muted empty">No releases yet. Create one, add finished work, then publish it to the changelog.</p>
      )}
      {(releases.data as Release[] | null)?.map((r) => {
        const items = work.filter((f) => f.release_id === r.id);
        return (
          <section className="panel" key={r.id}>
            <div className="section-head">
              <h2>{r.version}{r.title && ` · ${r.title}`}</h2>
              <span className={`tag${r.released_on ? " state-active" : ""}`}>
                {r.released_on ? `Released ${r.released_on}` : "Draft"}
              </span>
            </div>
            {r.notes && <p className="pre">{r.notes}</p>}
            {groups(items).map(([heading, list]) => (
              <div key={heading}>
                <p className="eyebrow">{heading}</p>
                <ul className="rows">
                  {list.map((f) => (
                    <li key={f.num}>
                      <Link className="tag ref" href={`/org/${id}/r/${repo}/features/${f.num}`}>{f.ref}</Link>
                      <span className="who">{f.title}</span>
                      {f.status !== "Done" && <span className="warn">{f.status}</span>}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
            {!items.length && <p className="muted">No work items. Choose this release on an item&apos;s page, or add all finished work.</p>}
            <div className="actions">
              {ok && !r.released_on && waiting > 0 && (
                <form action={addFinished.bind(null, id, repo, r.id)}><SubmitButton className="ghost">Add finished items</SubmitButton></form>
              )}
              {ok && (
                <DialogButton label="Edit" title="Edit release" className="ghost">
                  <form action={editRelease.bind(null, id, repo, r.id)}>
                    <ReleaseFields release={r} />
                    <footer><SubmitButton>Save changes</SubmitButton></footer>
                  </form>
                </DialogButton>
              )}
              <CopyButton text={changelog(r, items)}>Copy as Markdown</CopyButton>
              {ok && (
                <form action={publish.bind(null, id, repo, r.id, !r.released_on)}>
                  {r.released_on ? <SubmitButton className="ghost">Unpublish</SubmitButton> : <SubmitButton>Publish</SubmitButton>}
                </form>
              )}
              {ok && (
                <form action={removeRelease.bind(null, id, repo, r.id)}>
                  <ConfirmButton message={`Delete release ${r.version}? Its work items are kept.`}>Delete</ConfirmButton>
                </form>
              )}
            </div>
          </section>
        );
      })}
    </>
  );
}
