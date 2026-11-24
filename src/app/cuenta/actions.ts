"use server";
import { redirect } from "next/navigation";
import { supa } from "@/lib/supabase/server";
import { problemaContrasena, requerirEquipo } from "@/lib/sesion";

export async function cambiarMiContrasena(form: FormData) {
  await requerirEquipo();
  const actual = String(form.get("actual") ?? "");
  const nueva = String(form.get("contrasena") ?? "");
  const repetida = String(form.get("repetida") ?? "");
  const err = (m: string) => redirect("/cuenta?error=" + encodeURIComponent(m));
  const p = problemaContrasena(nueva);
  if (p) err(p);
  if (nueva !== repetida) err("La contraseña nueva y su confirmación no coinciden.");
  if (nueva === actual) err("La contraseña nueva debe ser distinta de la actual.");
  const s = await supa();
  // Supabase Auth exige la contraseña actual (security_update_password_require_current_password).
  const { error } = await s.auth.updateUser({ password: nueva, current_password: actual });
  if (error) {
    if (error.code?.startsWith("current_password")) err("La contraseña actual no es correcta.");
    if (error.code === "same_password") err("La contraseña nueva debe ser distinta de la actual.");
    err("No se pudo cambiar: " + error.message);
  }
  const { data } = await s.auth.getUser();
  await s.schema("auditoria").rpc("registrar", { p_proyecto: null, p_accion: "cambiar_mi_contrasena", p_objeto: "usuario", p_objeto_id: data.user?.id ?? "", p_detalle: {} });
  redirect("/cuenta?ok=" + encodeURIComponent("Contraseña cambiada."));
}
