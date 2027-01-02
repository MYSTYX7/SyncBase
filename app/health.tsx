import type { prHealth } from "@/lib/ci";

const checks = { success: "Checks passed", failure: "Checks failed", pending: "Checks running" };
const review = { approved: "Approved", changes: "Changes requested" };

export default function Health({ h }: { h: ReturnType<typeof prHealth> }) {
  return (
    <>
      {h.checks && <span className={`tag ci-${h.checks}`} title={h.failed.join(", ")}>{checks[h.checks]}</span>}
      {h.review && <span className={`tag ci-${h.review === "approved" ? "success" : "failure"}`}>{review[h.review]}</span>}
    </>
  );
}
