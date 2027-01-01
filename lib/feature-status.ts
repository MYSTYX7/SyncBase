export function featureStatus(
  f: { rework: boolean; done: boolean },
  prStates: string[],
  hasCommits: boolean,
) {
  return f.rework ? "In progress"
    : f.done ? "Done"
    : prStates.includes("open") ? "In review"
    : prStates.includes("merged") ? "Done"
    : hasCommits || prStates.length ? "In progress" : "To do";
}

export const dateIn = (time: string | number | Date) =>
  new Date(time).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
