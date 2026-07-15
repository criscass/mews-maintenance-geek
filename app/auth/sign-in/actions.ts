"use server";

import { redirect } from "next/navigation";
import { auth } from "@/lib/auth/server";

export async function signInAction(formData: FormData) {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  const { error } = await auth.signIn.email({ email, password });
  if (error) {
    const message = error.message ?? "Sign in failed. Check your email and password.";
    redirect(`/auth/sign-in?error=${encodeURIComponent(message)}`);
  }

  redirect("/");
}
