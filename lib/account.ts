import { cache } from "react";
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "crypto";
import { adminDb } from "@/lib/db";

// Tokens are encrypted before they reach the database.
const key = () => createHash("sha256").update(`buildwise:${process.env.GITHUB_CLIENT_SECRET}`).digest();

function seal(text: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64");
}

function open(sealed: string) {
  const data = Buffer.from(sealed, "base64");
  const cipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  cipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([cipher.update(data.subarray(28)), cipher.final()]).toString("utf8");
}

export async function exchange(params: Record<string, string>) {
  return fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { Accept: "application/json", "Content-Type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.GITHUB_CLIENT_ID, client_secret: process.env.GITHUB_CLIENT_SECRET, ...params,
    }),
  }).then((r) => r.json());
}

type Token = { access_token: string; refresh_token?: string; expires_in?: number };
const stored = (t: Token) => ({
  access_token: seal(t.access_token),
  refresh_token: t.refresh_token ? seal(t.refresh_token) : null,
  expires_at: t.expires_in ? new Date(Date.now() + t.expires_in * 1000).toISOString() : null,
});

export async function saveAccount(userId: string, token: Token) {
  const user = await fetch("https://api.github.com/user", {
    headers: { Authorization: `Bearer ${token.access_token}`, Accept: "application/vnd.github+json" },
  }).then((r) => r.json());
  if (!user.login) throw new Error("GitHub did not return a user");
  const { error } = await adminDb().from("github_accounts").upsert({
    user_id: userId, login: user.login, name: user.name, avatar_url: user.avatar_url, ...stored(token),
  });
  if (error) throw new Error(error.message);
}

// The public details only. Call with the signed-in user's own id.
export const getAccount = cache(async (userId: string) => {
  const { data } = await adminDb().from("github_accounts").select("login, name, avatar_url")
    .eq("user_id", userId).maybeSingle();
  return data as { login: string; name: string | null; avatar_url: string | null } | null;
});

// A working token for this user, or null if they have not connected or it can no longer be renewed.
export async function userToken(userId: string): Promise<string | null> {
  const db = adminDb();
  const { data } = await db.from("github_accounts").select().eq("user_id", userId).maybeSingle();
  if (!data) return null;
  try {
    if (!data.expires_at || Date.parse(data.expires_at) > Date.now() + 60000) return open(data.access_token);
    const fresh = await exchange({ grant_type: "refresh_token", refresh_token: open(data.refresh_token) });
    if (!fresh.access_token) return null;
    await db.from("github_accounts").update(stored(fresh)).eq("user_id", userId);
    return fresh.access_token;
  } catch (e) {
    console.error(e);
    return null;
  }
}

export async function removeAccount(userId: string) {
  const token = await userToken(userId);
  if (token) {
    // Also withdraw the permission on GitHub. Removal here happens even if this fails.
    const basic = Buffer.from(`${process.env.GITHUB_CLIENT_ID}:${process.env.GITHUB_CLIENT_SECRET}`).toString("base64");
    await fetch(`https://api.github.com/applications/${process.env.GITHUB_CLIENT_ID}/grant`, {
      method: "DELETE",
      headers: { Authorization: `Basic ${basic}`, Accept: "application/vnd.github+json" },
      body: JSON.stringify({ access_token: token }),
    }).catch(console.error);
  }
  const { error } = await adminDb().from("github_accounts").delete().eq("user_id", userId);
  if (error) throw new Error(error.message);
}
