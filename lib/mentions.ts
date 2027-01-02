const pattern = /(^|\s)@([a-z0-9._+-]*[a-z0-9_+-])/gi;

// A teammate's handle is the part of their email before the @.
export const handle = (email: string) => email.split("@")[0].toLowerCase();

export function mentioned(text: string, emails: string[]) {
  const names = [...text.matchAll(pattern)].map((m) => m[2].toLowerCase());
  return emails.filter((e) => names.includes(handle(e)));
}

// On GitHub "@name" would notify whoever owns that login, so teammates' handles go out as code.
export function quietMentions(text: string, emails: string[]) {
  const ours = new Set(emails.map(handle));
  return text.replace(pattern, (all, before, name) => (ours.has(name.toLowerCase()) ? `${before}\`@${name}\`` : all));
}
