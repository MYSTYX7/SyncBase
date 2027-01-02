"use client";
import Link from "next/link";
import Logo from "./logo";
import { useEffect, useState } from "react";
import SearchBox from "./search-box";
import UserMenu, { type Me } from "./user-menu";
import { useParams, usePathname } from "next/navigation";

const icons = {
  home: "M3 11l9-8 9 8M5 10v10h14V10M10 20v-6h4v6",
  repos: "M4 5a2 2 0 0 1 2-2h13v15H6a2 2 0 0 0-2 2zm0 15a2 2 0 0 0 2 2h13v-4",
  overview: "M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10",
  updates: "M6 16V10a6 6 0 0 1 12 0v6l2 2H4zM10 21h4",
  features: "M4 4h4v16H4zM10 4h4v10h-4zM16 4h4v13h-4z",
  milestones: "M5 21V4m0 0h12l-2.5 4L17 12H5",
  sprints: "M20 12a8 8 0 1 1-2.5-5.8M20 3v4h-4",
  reports: "M4 20V4m0 16h16M8 16v-4m4 4V8m4 8v-6",
  timeline: "M4 6h9M8 12h11M5 18h7",
  ideas: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z",
  backlog: "M9 6h11M9 12h11M9 18h11M4 6h1M4 12h1M4 18h1",
  releases: "M20 13l-7 7-9-9V4h7zM8 8h.01",
  roadmap: "M9 20l-6-3V4l6 3 6-3 6 3v13l-6-3zM9 7v13M15 4v13",
  specs: "M6 3h9l4 4v14H6zM14 3v5h5M9 13h7M9 17h7",
  pulls: "M6 8v8M6 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm12 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm0 0V9a3 3 0 0 0-3-3h-3m0 0 3-3m-3 3 3 3",
  settings: "M4 6h10m4 0h2M4 12h2m4 0h10M4 18h12m4 0h0M16 4v4M8 10v4M18 16v4",
};

export default function Shell({ orgId, orgName, repos, me, children }: {
  orgId: string; orgName: string; repos: { id: string; name: string }[]; me: Me; children: React.ReactNode;
}) {
  const path = usePathname();
  const { repo } = useParams<{ repo?: string }>();
  const org = `/org/${orgId}`;
  const base = `${org}/r/${repo}`;
  const [counts, setCounts] = useState<Record<string, number>>({});

  // Refresh on every page change and once a minute. Opening Updates marks them read.
  useEffect(() => {
    let current = true;
    const load = (markRepo?: string) =>
      fetch("/api/unread", { method: "POST", body: JSON.stringify({ orgId, markRepo }) })
        .then((r) => (r.ok ? r.json() : Promise.reject()))
        .then((c) => current && setCounts(c)).catch(() => {});
    load(path.endsWith("/updates") ? repo : undefined);
    const timer = setInterval(() => document.hidden || load(), 60000);
    return () => { current = false; clearInterval(timer); };
  }, [orgId, path, repo]);
  const badge = (n: number) => n > 0 && <b className="badge" aria-label={`${n} unread`}>{n > 99 ? "99+" : n}</b>;
  const total = Object.values(counts).reduce((a, b) => a + b, 0);

  const item = (href: string, icon: keyof typeof icons, label: string, exact = false, count = 0) => {
    const active = path === href || (!exact && path.startsWith(href + "/"));
    return (
      <Link href={href} className={active ? "active" : ""}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d={icons[icon]} /></svg>
        <span>{label}</span>
        {badge(count)}
      </Link>
    );
  };

  return (
    <>
      <header className="top">
        <Link href={org} aria-label="BuildWise home"><Logo /></Link>
        <em>/</em>
        <Link href="/" title="Switch organization">{orgName}</Link>
        {repo && (
          <>
            <em>/</em>
            <Link href={base}>{repos.find((r) => r.id === repo)?.name}</Link>
          </>
        )}
        <div className="top-end"><SearchBox orgId={orgId} /><UserMenu orgId={orgId} me={me} /></div>
      </header>
      <nav className="rail">
        {item(org, "home", "Home", true)}
        {item(`${org}/repos`, "repos", "Repositories", true, total)}
        {item(`${org}/ideas`, "ideas", "Idea inbox")}
        {repo && (
          <>
            <hr />
            {item(base, "overview", "Overview", true)}
            {item(`${base}/updates`, "updates", "Updates", false, counts[repo] ?? 0)}
            {item(`${base}/features`, "features", "Board")}
            {item(`${base}/specs`, "specs", "Specs")}
            {item(`${base}/backlog`, "backlog", "Backlog")}
            {item(`${base}/sprints`, "sprints", "Sprints")}
            {item(`${base}/milestones`, "milestones", "Milestones")}
            {item(`${base}/releases`, "releases", "Releases")}
            {item(`${base}/roadmap`, "roadmap", "Roadmap")}
            {item(`${base}/timeline`, "timeline", "Timeline")}
            {item(`${base}/reports`, "reports", "Reports")}
            {item(`${base}/pulls`, "pulls", "Pull requests")}
          </>
        )}
        <hr />
        {item(`${org}/settings`, "settings", "Settings")}
      </nav>
      <main className="main">{children}</main>
    </>
  );
}
