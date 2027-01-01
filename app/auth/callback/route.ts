import { NextResponse, type NextRequest } from "next/server";
import { userDb } from "@/lib/db";

export async function GET(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("code");
  if (code) await (await userDb()).auth.exchangeCodeForSession(code);
  return NextResponse.redirect(new URL("/", process.env.NEXT_PUBLIC_SITE_URL));
}
