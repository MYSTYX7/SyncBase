import { adminDb, currentUser, userDb } from "@/lib/db";

// Row level security decides who may see the file; the link then works for one minute.
export async function GET(_: Request, { params }: { params: Promise<{ file: string }> }) {
  const id = Number((await params).file);
  if (!Number.isInteger(id) || !(await currentUser())) return new Response("Not found", { status: 404 });
  const { data: a } = await (await userDb()).from("attachments").select("name, path").eq("id", id).maybeSingle();
  if (!a) return new Response("Not found", { status: 404 });
  // Always downloaded, never shown in the browser.
  const { data } = await adminDb().storage.from("attachments").createSignedUrl(a.path, 60, { download: a.name });
  return data ? Response.redirect(data.signedUrl) : new Response("Not found", { status: 404 });
}
