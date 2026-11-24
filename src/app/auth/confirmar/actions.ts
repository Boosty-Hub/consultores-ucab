"use server";
import { redirect } from "next/navigation";
import type { EmailOtpType } from "@supabase/supabase-js";
import { supa } from "@/lib/supabase/server";

export async function confirmarAcceso(form: FormData) {
  const token_hash = String(form.get("token_hash") ?? "");
  const type = (String(form.get("type") ?? "email") || "email") as EmailOtpType;
  const code = String(form.get("code") ?? "");
  const s = await supa();
  const { error } = code
    ? await s.auth.exchangeCodeForSession(code)
    : await s.auth.verifyOtp({ token_hash, type });
  if (error) {
    redirect(`/auth/confirmar?error=${encodeURIComponent("El enlace venció o ya se usó. Pide uno nuevo.")}`);
  }
  redirect("/");
}
