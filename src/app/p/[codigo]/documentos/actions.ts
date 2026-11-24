"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";

export async function cambiarEstadoReq(form: FormData) {
  const s = await supa();
  const id = String(form.get("id"));
  const estado = String(form.get("estado"));
  const ruta = String(form.get("ruta"));
  const { data } = await s.schema("evidencia").from("requerimiento").update({ estado } as never).eq("id", id).select("proyecto_id").single();
  if (data) await s.schema("auditoria").rpc("registrar", { p_proyecto: data.proyecto_id, p_accion: "estado_requerimiento", p_objeto: "requerimiento", p_objeto_id: id, p_detalle: { estado } });
  revalidatePath(ruta);
}

export async function registrarDocumento(d: {
  proyecto_id: string; categoria: "cliente" | "proyecto"; tipo: string | null; requerimiento_id: string | null;
  titulo: string; archivo_path: string; nombre_archivo: string; mime: string; tamano: number; sha256: string; notas: string | null; ruta: string;
}): Promise<{ ok: boolean; error?: string }> {
  const s = await supa();
  const { ruta, ...fila } = d;
  const { data, error } = await s.schema("evidencia").from("documento").insert(fila as never).select("id").single();
  if (error) return { ok: false, error: error.code === "23505" ? "Ese archivo ya está cargado en el proyecto." : error.message };
  if (fila.requerimiento_id) await s.schema("evidencia").from("requerimiento").update({ estado: "recibido" } as never).eq("id", fila.requerimiento_id).eq("estado", "solicitado");
  await s.schema("auditoria").rpc("registrar", { p_proyecto: fila.proyecto_id, p_accion: "subir_documento", p_objeto: "documento", p_objeto_id: data.id, p_detalle: { categoria: fila.categoria, titulo: fila.titulo } });
  revalidatePath(ruta);
  return { ok: true };
}
