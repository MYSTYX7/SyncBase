type Pr = { number: number; state: string; head_sha?: string | null };
type Check = { sha: string; name: string; state: string };
type Review = { number: number; reviewer: string; state: string };

// The combined checks and review verdict of one pull request.
export function prHealth(pr: Pr, checks: Check[], reviews: Review[]) {
  const mine = checks.filter((c) => c.sha === pr.head_sha);
  const votes = reviews.filter((r) => r.number === pr.number);
  const failed = mine.filter((c) => c.state === "failure").map((c) => c.name);
  return {
    checks: failed.length ? "failure" : mine.some((c) => c.state === "pending") ? "pending" : mine.length ? "success" : null,
    failed,
    review: votes.some((v) => v.state === "changes_requested") ? "changes"
      : votes.some((v) => v.state === "approved") ? "approved" : null,
  } as const;
}
