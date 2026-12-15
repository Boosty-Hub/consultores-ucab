"use server";
import { cookies } from "next/headers";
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
  // Vuelta a la pantalla que pidió el enlace (p. ej., confirmar una ronda de validación). Solo rutas propias.
  const jar = await cookies();
  const siguiente = jar.get("siguiente")?.value ?? "";
  if (siguiente) jar.delete("siguiente");
  redirect(/^\/portal\/[A-Za-z0-9/_-]+$/.test(siguiente) ? siguiente : "/");
}
