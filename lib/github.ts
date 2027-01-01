import { createSign } from "crypto";
import { readFileSync } from "fs";

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString("base64url");

async function call(path: string, token: string, body: object) {
  const res = await fetch(`https://api.github.com${path}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`GitHub ${res.status} on ${path}: ${await res.text()}`);
  return res.json();
}

// A short-lived token limited to one repository and to issues.
export async function repoToken(installationId: number, repoId: number) {
  const now = Math.floor(Date.now() / 1000);
  const data = `${b64({ alg: "RS256", typ: "JWT" })}.${b64({
    iat: now - 60, exp: now + 540, iss: process.env.GITHUB_CLIENT_ID,
  })}`;
  // Hosts like Vercel take the key itself; on your computer a file path works.
  const key = process.env.GITHUB_PRIVATE_KEY?.replace(/\\n/g, "\n")
    || readFileSync(process.env.GITHUB_PRIVATE_KEY_PATH!, "utf8");
  const jwt = `${data}.${createSign("RSA-SHA256").update(data).sign(key, "base64url")}`;
  const { token } = await call(`/app/installations/${installationId}/access_tokens`, jwt, {
    repository_ids: [repoId], permissions: { issues: "write" },
  });
  return token as string;
}

export const createIssue = (token: string, repo: string, title: string, body: string) =>
  call(`/repos/${repo}/issues`, token, { title, body });

export const createComment = (token: string, repo: string, issue: number, body: string) =>
  call(`/repos/${repo}/issues/${issue}/comments`, token, { body });
