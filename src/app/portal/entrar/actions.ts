"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { supa, supaAdmin } from "@/lib/supabase/server";

/**
 * Portal del cliente: enlace al correo, solo para cuentas de cliente activas.
 * La pantalla responde igual exista o no la cuenta (no revela quién tiene acceso).
 */
export async function pedirEnlace(form: FormData) {
  const correo = String(form.get("correo") ?? "").trim().toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(correo)) redirect("/portal/entrar?error=" + encodeURIComponent("Escribe un correo válido."));
  const { data: p } = await supaAdmin().schema("core").from("perfil").select("tipo, activo").eq("correo", correo).maybeSingle();
  if (p?.tipo === "cliente" && p.activo) {
    const h = await headers();
    const origen = `${h.get("x-forwarded-proto") ?? "http"}://${h.get("host")}`;
    const s = await supa();
    await s.auth.signInWithOtp({ email: correo, options: { shouldCreateUser: false, emailRedirectTo: `${origen}/auth/confirmar` } });
  }
  redirect("/portal/entrar?enviado=1");
}
