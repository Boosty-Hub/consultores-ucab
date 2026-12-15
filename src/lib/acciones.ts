import { redirect } from "next/navigation";
import { supa } from "@/lib/supabase/server";

/** Deja rastro en auditoría con el actor real (la sesión del usuario). */
export async function auditar(proyectoId: string | null, accion: string, objeto: string, objetoId: string, detalle: Record<string, unknown> = {}) {
  const s = await supa();
  await s.schema("auditoria").rpc("registrar", { p_proyecto: proyectoId, p_accion: accion, p_objeto: objeto, p_objeto_id: objetoId, p_detalle: detalle });
}

/** Vuelve a la ruta con un aviso (?ok= / ?error=). */
export function volver(ruta: string, clave: "ok" | "error", msg: string): never {
  // El ancla (#…) va siempre al final: si no, el aviso quedaría dentro del ancla y no se vería.
  const [sinAncla, ancla] = ruta.split("#");
  const limpia = sinAncla.replace(/[?&](ok|error)=[^&#]*/g, "");
  redirect(`${limpia}${limpia.includes("?") ? "&" : "?"}${clave}=${encodeURIComponent(msg)}${ancla ? `#${ancla}` : ""}`);
}

/** Traduce errores de Postgres/RLS a un mensaje para la persona. */
export function mensajeError(e: { message?: string; code?: string } | null | undefined) {
  if (!e) return "Error desconocido.";
  if (e.code === "42501" || /row-level security|permission denied/i.test(e.message ?? "")) return "Tu rol no permite esta acción.";
  if (e.code === "23505") return "Ya existe un registro con esos datos.";
  return e.message ?? "Error desconocido.";
}

export const texto = (f: FormData, k: string) => String(f.get(k) ?? "").trim();
