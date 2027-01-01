// Finds a feature number such as F-12 in a branch name, title or commit message.
export const featureRef = (...texts: string[]) =>
  texts.join(" ").match(/\bF-\d+\b/i)?.[0].toUpperCase() ?? null;
