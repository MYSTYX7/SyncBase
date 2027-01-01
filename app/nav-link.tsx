"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export default function NavLink({ href, exact, color = "red", children }: {
  href: string; exact?: boolean; color?: string; children: React.ReactNode;
}) {
  const path = usePathname();
  const active = path === href || (!exact && path.startsWith(href + "/"));
  return <Link href={href} className={`c-${color}${active ? " active" : ""}`}>{children}</Link>;
}
