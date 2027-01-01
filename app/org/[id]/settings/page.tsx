import SubmitButton from "@/app/submit-button";
import ConfirmButton from "@/app/confirm-button";
import { requireUser, userDb } from "@/lib/db";
import { cancelInvite, changeRole, invite, removeMember, setAlerts } from "./team";

const roleOptions = (
  <>
    <option value="admin">Admin</option>
    <option value="pm">PM</option>
    <option value="engineer">Engineer</option>
    <option value="viewer">Viewer</option>
  </>
);

type Props = { params: Promise<{ id: string }>; searchParams: Promise<{ m?: string }> };

export default async function Settings({ params, searchParams }: Props) {
  const { id } = await params;
  const { m } = await searchParams;
  const user = await requireUser();
  const db = await userDb();
  const [{ data: members }, { data: invites }] = await Promise.all([
    db.from("memberships").select().eq("org_id", id).order("email"),
    db.from("invites").select().eq("org_id", id).order("email"),
  ]);
  const isAdmin = members?.some((x) => x.user_id === user.id && x.role === "admin");
  const alerts = members?.find((x) => x.user_id === user.id)?.email_alerts;
  const admins = members?.filter((x) => x.role === "admin").length;

  return (
    <>
      <h1>Settings</h1>
      {m && <p className="notice" role="status">{m}</p>}

      <h2>Team</h2>
      <ul className="list">
        {members?.map((x) => {
          const me = x.user_id === user.id;
          const lastAdmin = x.role === "admin" && admins === 1;
          return (
            <li className="row" key={x.user_id}>
              <span className="who">{x.email}{me && <span className="muted"> (you)</span>}</span>
              {!isAdmin || lastAdmin ? (
                <>
                  <span className="tag">{x.role === "pm" ? "PM" : x.role}</span>
                  {lastAdmin && isAdmin && <span className="muted">Only admin</span>}
                </>
              ) : (
                <>
                  <form action={changeRole.bind(null, id, x.user_id)} key={x.role}>
                    <select name="role" defaultValue={x.role} aria-label={`Role of ${x.email}`}>{roleOptions}</select>
                    <button className="ghost">Save role</button>
                  </form>
                  <form action={removeMember.bind(null, id, x.user_id)}>
                    <ConfirmButton message={me
                      ? "Leave this organization? You will lose access immediately."
                      : `Remove ${x.email}? They lose access immediately.`}>
                      {me ? "Leave" : "Remove"}
                    </ConfirmButton>
                  </form>
                </>
              )}
            </li>
          );
        })}
      </ul>

      {!!invites?.length && (
        <>
          <h2>Pending invites</h2>
          <ul className="list">
            {invites.map((x) => (
              <li className="row" key={x.email}>
                <span className="who">{x.email}</span>
                <span className="tag">{x.role === "pm" ? "PM" : x.role}</span>
                {isAdmin && (
                  <form action={cancelInvite.bind(null, id, x.email)}>
                    <button className="ghost">Cancel invite</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      {isAdmin && (
        <form action={invite.bind(null, id)} className="toolbar">
          <label className="field grow"><span>Invite by email</span>
            <input name="email" type="email" placeholder="teammate@company.com" required />
          </label>
          <label className="field"><span>Role</span><select name="role" defaultValue="engineer">{roleOptions}</select></label>
          <SubmitButton>Send invite</SubmitButton>
        </form>
      )}

      <h2>Email alerts</h2>
      <p className="muted">Comments, change requests, GitHub replies and pull requests. Admins and PMs get all of them; others get those for features they own, and engineers also get change requests on features with no owner.</p>
      <form action={setAlerts.bind(null, id, !alerts)}>
        <button className="ghost">{alerts ? "Turn my email alerts off" : "Turn my email alerts on"}</button>
      </form>

    </>
  );
}
