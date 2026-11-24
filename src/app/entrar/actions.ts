"use server";
import { redirect } from "next/navigation";
import { supa } from "@/lib/supabase/server";

const GENERICO = "Correo o contraseña incorrectos.";

/** Acceso del equipo UCAB: correo y contraseña. El cliente entra por /portal/entrar con enlace al correo. */
export async function entrarConContrasena(form: FormData) {
  const correo = String(form.get("correo") ?? "").trim().toLowerCase();
  const contrasena = String(form.get("contrasena") ?? "");
  if (!correo || !contrasena) redirect("/entrar?error=" + encodeURIComponent(GENERICO));
  const s = await supa();
  const { data, error } = await s.auth.signInWithPassword({ email: correo, password: contrasena });
  if (error || !data.user) {
    const msg = error?.status === 429 ? "Demasiados intentos. Espera unos minutos y vuelve a probar." : GENERICO;
    redirect("/entrar?error=" + encodeURIComponent(msg));
  }
  const { data: p } = await s.schema("core").from("perfil").select("tipo, activo").eq("id", data.user.id).maybeSingle();
  if (!p || !p.activo || p.tipo !== "equipo") {
    await s.auth.signOut();
    redirect("/entrar?error=" + encodeURIComponent(GENERICO));
  }
  await s.schema("auditoria").rpc("registrar", { p_proyecto: null, p_accion: "acceso_admin", p_objeto: "perfil", p_objeto_id: data.user.id, p_detalle: {} });
  redirect("/proyectos");
}
