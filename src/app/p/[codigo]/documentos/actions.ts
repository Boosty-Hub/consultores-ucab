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
  const fechaEsperada = texto(form, "fecha_esperada");
  const { data, error } = await s.schema("evidencia").from("requerimiento").update({
    descripcion, notas: texto(form, "notas") || null,
    fecha_esperada: /^\d{4}-\d{2}-\d{2}$/.test(fechaEsperada) ? fechaEsperada : null,
    respuesta_ucab: texto(form, "respuesta_ucab") || null,
    visible_portal: form.get("visible_portal") === "on",
    ...(form.get("limpiar_propuesta") === "on" ? { propuesta_estado: null } : {}),
  } as never).eq("id", id).select("proyecto_id").single();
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

// ───────────────────────── P0 · entregas del cliente (cuarentena) ─────────────────────────

/** Acepta una entrega: copia el archivo de cuarentena a documentos, lo registra como evidencia y resuelve la solicitud. */
export async function aceptarEntrega(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const estadoReq = texto(form, "estado_req") === "parcial" ? "parcial" : "recibido";
  const respuesta = texto(form, "respuesta") || "Recibido conforme.";
  const s = await supa();
  const { data: e } = await s.schema("portal").from("entrega").select("*").eq("id", id).single();
  if (!e || e.estado !== "recibida") volver(ruta, "error", "Esa entrega ya fue revisada.");
  const { data: blob, error: eDesc } = await s.storage.from("cuarentena").download(e.archivo_path);
  if (eDesc || !blob) volver(ruta, "error", "No se pudo leer el archivo en cuarentena: " + (eDesc?.message ?? ""));
  const destino = `${e.proyecto_id}/cliente/${e.sha256.slice(0, 16)}-${e.archivo_path.split("/").pop()?.replace(/^[0-9a-f]{16}-/, "")}`;
  const up = await s.storage.from("documentos").upload(destino, blob, { contentType: e.mime || "application/octet-stream", upsert: false });
  if (up.error && !/exists/i.test(up.error.message)) volver(ruta, "error", "No se pudo mover el archivo: " + up.error.message);
  let documentoId: string | null = null;
  const ins = await s.schema("evidencia").from("documento").insert({
    proyecto_id: e.proyecto_id, categoria: "cliente", tipo: "entrega_portal", requerimiento_id: e.requerimiento_id, titulo: e.nombre_archivo.replace(/\.[^.]+$/, ""),
    archivo_path: destino, nombre_archivo: e.nombre_archivo, mime: e.mime, tamano: e.tamano, sha256: e.sha256, notas: e.comentario,
  } as never).select("id").single();
  if (ins.error?.code === "23505") {
    const { data: ya } = await s.schema("evidencia").from("documento").select("id").eq("proyecto_id", e.proyecto_id).eq("sha256", e.sha256).single();
    documentoId = ya?.id ?? null;
  } else if (ins.error) volver(ruta, "error", mensajeError(ins.error));
  else documentoId = ins.data.id;
  const { data: u } = await s.auth.getUser();
  await s.schema("portal").from("entrega").update({ estado: "aceptada", documento_id: documentoId, revisado_por: u.user?.id, revisado_en: new Date().toISOString() }).eq("id", id);
  if (e.requerimiento_id) await s.schema("evidencia").from("requerimiento").update({ estado: estadoReq, respuesta_ucab: respuesta } as never).eq("id", e.requerimiento_id);
  await s.storage.from("cuarentena").remove([e.archivo_path]);
  await auditar(e.proyecto_id, "aceptar_entrega", "entrega", id, { archivo: e.nombre_archivo, estado: estadoReq });
  revalidatePath(ruta);
  volver(ruta, "ok", `Aceptado: «${e.nombre_archivo}» ya es documento del proyecto.`);
}

export async function rechazarEntrega(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const motivo = texto(form, "motivo");
  if (motivo.length < 5) volver(ruta, "error", "Escribe el motivo: el cliente lo verá para enviar una nueva versión.");
  const s = await supa();
  const { data: u } = await s.auth.getUser();
  const { data: e, error } = await s.schema("portal").from("entrega")
    .update({ estado: "rechazada", motivo, revisado_por: u.user?.id, revisado_en: new Date().toISOString() }).eq("id", id).eq("estado", "recibida")
    .select("proyecto_id, requerimiento_id, nombre_archivo, archivo_path").single();
  if (error || !e) volver(ruta, "error", "Esa entrega ya fue revisada.");
  if (e.requerimiento_id) await s.schema("evidencia").from("requerimiento").update({ respuesta_ucab: motivo } as never).eq("id", e.requerimiento_id);
  await s.storage.from("cuarentena").remove([e.archivo_path]);
  await auditar(e.proyecto_id, "rechazar_entrega", "entrega", id, { archivo: e.nombre_archivo });
  revalidatePath(ruta);
  volver(ruta, "ok", "Rechazado. El cliente verá el motivo y podrá enviar otra versión.");
}
