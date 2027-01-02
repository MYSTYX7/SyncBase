export type Release = {
  id: number; version: string; title: string; notes: string; released_on: string | null;
};
type Item = { title: string; type: string };

export function groups<T extends Item>(items: T[]) {
  return ([["New", "feature"], ["Fixed", "bug"], ["Improved", "task"]] as const)
    .map(([heading, type]) => [heading, items.filter((i) => i.type === type)] as const)
    .filter(([, list]) => list.length);
}

export function changelog(r: Release, items: Item[]) {
  return [
    `## ${r.version}${r.title ? ` - ${r.title}` : ""}`,
    r.released_on, r.notes,
    ...groups(items).map(([heading, list]) => `### ${heading}\n${list.map((i) => `- ${i.title}`).join("\n")}`),
  ].filter(Boolean).join("\n\n");
}
