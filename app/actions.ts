"use server";
import { redirect } from "next/navigation";
import { userDb } from "@/lib/db";

export async function signOut() {
  await (await userDb()).auth.signOut();
  redirect("/login");
}
