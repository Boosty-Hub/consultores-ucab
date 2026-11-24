"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { lineas } from "@/lib/datos";

/** Agrega requerimientos al checklist (uno por línea) en un bloque. */
export async function agregarRequerimientos(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const bloque = texto(form, "bloque");
  const items = lineas(texto(form, "descripciones")).filter((l) => l.length >= 3);
  if (!/^[A-F]$/.test(bloque) || !items.length) volver(ruta, "error", "Elige el bloque y escribe al menos un requerimiento.");
  const s = await supa();
  const { data: ult } = await s.schema("evidencia").from("requerimiento").select("orden").eq("proyecto_id", proyectoId).eq("bloque", bloque).order("orden", { ascending: false }).limit(1).maybeSingle();
  const base = ult?.orden ?? 0;
  const { error } = await s.schema("evidencia").from("requerimiento").insert(items.map((descripcion, i) => ({ proyecto_id: proyectoId, bloque, orden: base + i + 1, descripcion })) as never);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "agregar_requerimientos", "requerimiento", proyectoId, { bloque, n: items.length });
  revalidatePath(ruta);
  volver(ruta, "ok", `${items.length} requerimiento(s) agregado(s) al bloque ${bloque}.`);
}

export async function editarRequerimiento(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  if (texto(form, "accion") === "eliminar") {
    const { count } = await s.schema("evidencia").from("documento").select("id", { count: "exact", head: true }).eq("requerimiento_id", id);
    if (count) volver(ruta, "error", "Ese requerimiento ya tiene documentos cargados: no se elimina. Cambia su estado o su descripción.");
    const { data, error } = await s.schema("evidencia").from("requerimiento").delete().eq("id", id).select("proyecto_id, descripcion").single();
    if (error) volver(ruta, "error", mensajeError(error));
    await auditar(data.proyecto_id, "eliminar_requerimiento", "requerimiento", id, { descripcion: data.descripcion });
    revalidatePath(ruta);
    volver(ruta, "ok", "Requerimiento eliminado.");
  }
  const descripcion = texto(form, "descripcion");
  if (descripcion.length < 3) volver(ruta, "error", "La descripción es muy corta.");
  const { data, error } = await s.schema("evidencia").from("requerimiento").update({ descripcion, notas: texto(form, "notas") || null } as never).eq("id", id).select("proyecto_id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "editar_requerimiento", "requerimiento", id);
  revalidatePath(ruta);
  volver(ruta, "ok", "Requerimiento actualizado.");
}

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
