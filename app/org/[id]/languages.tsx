import { unstable_cache } from "next/cache";
import { repoToken } from "@/lib/github";

// Bytes of code per language, asked from GitHub at most once an hour per repository.
const languagesOf = unstable_cache(async (installation: number, repo: number, name: string) => {
  const token = await repoToken(installation, repo);
  const res = await fetch(`https://api.github.com/repos/${name}/languages`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json" }, cache: "no-store",
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return (await res.json()) as Record<string, number>;
}, ["languages"], { revalidate: 3600 });

export default async function Languages({ repos }: {
  repos: { installation_id: number; github_id: number; full_name: string }[];
}) {
  const results = await Promise.allSettled(
    repos.slice(0, 20).map((r) => languagesOf(r.installation_id, r.github_id, r.full_name)));
  const bytes: Record<string, number> = {};
  for (const r of results) {
    if (r.status === "fulfilled") for (const [k, v] of Object.entries(r.value)) bytes[k] = (bytes[k] ?? 0) + v;
  }
  const total = Object.values(bytes).reduce((a, b) => a + b, 0);
  if (!total) return <p className="muted">No language data yet.</p>;
  const top = Object.entries(bytes).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const shade = (i: number) => `color-mix(in srgb, var(--accent) ${100 - i * 16}%, var(--line))`;
  return (
    <>
      <div className="stack">
        {top.map(([name, n], i) => <i key={name} style={{ width: `${(n / total) * 100}%`, background: shade(i) }} />)}
      </div>
      <ul className="legend-list">
        {top.map(([name, n], i) => (
          <li key={name}><i style={{ background: shade(i) }} /><span>{name}</span>
            <b>{((n / total) * 100).toFixed(1)}%</b></li>
        ))}
      </ul>
    </>
  );
}
