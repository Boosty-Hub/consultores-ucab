"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { evaluarReglas } from "@/lib/reglas";
import { CAMPOS_PROCESO, type ConfigProcesos } from "@/lib/procesos-campos";
import { abrirTablaProcesos, cruzarProcesos, guardarArbol, leerFuente, sugerirEjecutores } from "@/lib/procesos";

const campos = new Set<string>(["", ...CAMPOS_PROCESO.map((c) => c.clave)]);
const Config = z.object({
  hoja: z.string().min(1).max(200),
  fila_encabezado: z.number().int().min(1).max(500).nullable(),
  columnas: z.array(z.object({ indice: z.number().int().min(0).max(200), encabezado: z.string().max(300), campo: z.string().refine((c) => campos.has(c), "Campo desconocido.") })).max(200),
  rellenar: z.boolean(),
});
const Entrada = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("tabla"), documentoId: z.uuid(), cfg: Config }),
  z.object({ tipo: z.literal("lista"), texto: z.string().min(3, "Pega al menos una línea.").max(200_000) }),
]);
export type EntradaFuente = z.infer<typeof Entrada>;
const fallo = (e: unknown) => ({ ok: false as const, error: e instanceof z.ZodError ? e.issues[0]?.message ?? "Datos inválidos." : (e as Error).message });

/** La unidad elegida en la lista (por su nombre oficial). */
async function unidadPorNombre(proyectoId: string, nombre: string) {
  if (!nombre) return null;
  const { data } = await (await supa()).schema("org").from("unidad").select("id").eq("proyecto_id", proyectoId).eq("nombre", nombre).eq("activa", true).limit(1).maybeSingle();
  return (data?.id as string | undefined) ?? undefined;
}

async function reevaluar(proyectoId: string) {
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  return evaluarReglas(s, proyectoId, (p?.config ?? {}) as Record<string, unknown>);
}

/** Paso 1 (tabla): hojas, encabezados, sugerencia de mapeo y plantillas guardadas. */
export async function abrirTablaP(proyectoId: string, documentoId: string, filaFija: number | null) {
  const s = await supa();
  try {
    const [r, { data: pls }, { data: previa }] = await Promise.all([
      abrirTablaProcesos(s, proyectoId, documentoId, filaFija),
      s.schema("org").from("plantilla_importacion").select("id, nombre, config").eq("proyecto_id", proyectoId).eq("tipo", "tabla_procesos").order("nombre"),
      s.schema("procesos").from("fuente").select("id, nombre, manda, config").eq("proyecto_id", proyectoId).eq("documento_id", documentoId).eq("origen", "tabla").order("actualizado_en", { ascending: false }).limit(1).maybeSingle(),
    ]);
    return { ok: true as const, ...r, plantillas: (pls ?? []) as { id: string; nombre: string; config: ConfigProcesos }[], previa: previa as { id: string; nombre: string; manda: boolean; config: ConfigProcesos } | null };
  } catch (e) { return fallo(e); }
}

export async function vistaPreviaP(proyectoId: string, entrada: EntradaFuente) {
  const s = await supa();
  try { const r = await leerFuente(s, proyectoId, Entrada.parse(entrada) as Parameters<typeof leerFuente>[2]); return { ok: true as const, vista: r.vista }; }
  catch (e) { return fallo(e); }
}

/** Guarda la fuente (o la reemplaza si ya hay una con ese nombre), cruza dueños con el catálogo y deja rastro. */
export async function importarFuente(proyectoId: string, entrada: EntradaFuente, meta: { nombre: string; documentoId: string | null; manda: boolean; plantilla: string }) {
  const s = await supa();
  const pr = s.schema("procesos");
  try {
    const e = Entrada.parse(entrada) as Parameters<typeof leerFuente>[2];
    const nombre = meta.nombre.trim().slice(0, 200);
    if (nombre.length < 2) throw new Error("Ponle un nombre a la fuente (por ejemplo, «Inventario de procesos 2026»).");
    const r = await leerFuente(s, proyectoId, e);
    const plantilla = meta.plantilla.trim().slice(0, 120);
    if (e.tipo === "tabla" && plantilla.length >= 2) {
      const { error } = await s.schema("org").from("plantilla_importacion").upsert({ proyecto_id: proyectoId, nombre: plantilla, tipo: "tabla_procesos", config: e.cfg }, { onConflict: "proyecto_id,nombre" });
      if (error) throw new Error(mensajeError(error));
    }
    if (meta.manda) await pr.from("fuente").update({ manda: false }).eq("proyecto_id", proyectoId).eq("manda", true).neq("nombre", nombre);
    const { data: f, error } = await pr.from("fuente").upsert({
      proyecto_id: proyectoId, nombre, documento_id: e.tipo === "tabla" ? e.documentoId : meta.documentoId || null, origen: e.tipo,
      manda: meta.manda, config: e.tipo === "tabla" ? e.cfg : { texto: e.texto }, filas: r.filas,
    }, { onConflict: "proyecto_id,nombre" }).select("id").single();
    if (error) throw new Error(mensajeError(error));
    const g = await guardarArbol(s, proyectoId, f.id, r.raiz);
    const cruce = await cruzarProcesos(s, proyectoId);
    await auditar(proyectoId, "procesos_importar", "fuente_procesos", f.id, { nombre, origen: e.tipo, niveles: r.vista.niveles, nuevos: g.nuevos, eliminados: g.eliminados, manda: meta.manda, cruce });
    revalidatePath(`/p`, "layout");
    return { ok: true as const, vista: r.vista, guardado: g, cruce, fuenteId: f.id as string };
  } catch (err) { return fallo(err); }
}

export async function evaluarTrasProcesos(proyectoId: string) {
  const r = await reevaluar(proyectoId);
  revalidatePath(`/p`, "layout");
  return r.nuevas;
}

export async function marcarManda(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id"), proyectoId = texto(form, "proyecto_id");
  const pr = (await supa()).schema("procesos");
  await pr.from("fuente").update({ manda: false }).eq("proyecto_id", proyectoId).eq("manda", true);
  const { data, error } = await pr.from("fuente").update({ manda: true }).eq("id", id).select("nombre");
  if (error || !data?.length) volver(ruta, "error", error ? mensajeError(error) : "No se pudo marcar la fuente.");
  await auditar(proyectoId, "procesos_manda", "fuente_procesos", id, { nombre: data[0].nombre });
  await reevaluar(proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", `«${data[0].nombre}» es ahora la fuente que manda: la matriz y las comparaciones se arman sobre ella.`);
}

export async function eliminarFuente(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("procesos").from("fuente").delete().eq("id", id).select("proyecto_id, nombre");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Solo la PM o el socio eliminan fuentes de procesos.");
  await auditar(data[0].proyecto_id, "procesos_eliminar", "fuente_procesos", id, { nombre: data[0].nombre });
  await reevaluar(data[0].proyecto_id);
  revalidatePath(ruta);
  volver(ruta, "ok", `Fuente «${data[0].nombre}» eliminada con sus procesos y su matriz.`);
}

export async function cruzarProcesosAhora(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const s = await supa();
  let r: Awaited<ReturnType<typeof cruzarProcesos>>;
  try { r = await cruzarProcesos(s, proyectoId); } catch (e) { volver(ruta, "error", (e as Error).message); }
  await reevaluar(proyectoId);
  await auditar(proyectoId, "procesos_cruzar", "proyecto", proyectoId, r);
  revalidatePath(ruta);
  volver(ruta, "ok", `Cruce hecho: ${r.conDueno} de ${r.procesos} elementos con dueño reconocido.${r.sinReconocer ? ` ${r.sinReconocer} nombre(s) en la bandeja de Unidades.` : ""}`);
}

export async function proponerEjecutores(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const umbral = Math.min(0.95, Math.max(0.2, Number(texto(form, "umbral")) || 0.5));
  const s = await supa();
  let r: Awaited<ReturnType<typeof sugerirEjecutores>>;
  try { r = await sugerirEjecutores(s, proyectoId, umbral); } catch (e) { volver(ruta, "error", (e as Error).message); }
  await reevaluar(proyectoId);
  await auditar(proyectoId, "procesos_proponer", "proyecto", proyectoId, { ...r, umbral });
  revalidatePath(ruta);
  volver(ruta, "ok", `Propuesta hecha: ${r.conPropuesta} de ${r.elementos} elementos tienen al menos una unidad propuesta (${r.propuestas} en total). Revisa y confirma.`);
}

const MSJ_SIN_IA = "La propuesta con IA todavía no está activada: falta configurar la clave de la API de Anthropic en la plataforma. Mientras tanto, usa «Proponer por cruce».";

export async function proponerConIA(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id"), macro = texto(form, "macro");
  const s = await supa();
  const { data: hay, error: e1 } = await s.functions.invoke("matriz", { body: { comprobar: true } });
  if (e1 || !(hay as { ia?: boolean } | null)?.ia) {
    await auditar(proyectoId, "procesos_ia_sin_clave", "proyecto", proyectoId);
    volver(ruta, "error", MSJ_SIN_IA);
  }
  const { error } = await s.functions.invoke("matriz", { body: { proyecto_id: proyectoId, macro_id: macro || null } });
  if (error) volver(ruta, "error", `No se pudo iniciar la propuesta con IA: ${error.message}`);
  await auditar(proyectoId, "procesos_ia", "proyecto", proyectoId, { macro: macro || null });
  volver(ruta, "ok", "La IA está preparando la propuesta en segundo plano: recarga en uno o dos minutos. Cada propuesta cita las funciones de cargo que la sostienen.");
}

export async function decidirAsignacion(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id"), estado = texto(form, "estado");
  if (!["confirmada", "descartada", "propuesta"].includes(estado)) volver(ruta, "error", "Estado no válido.");
  const s = await supa();
  const { data: u } = await s.auth.getUser();
  const { data, error } = await s.schema("procesos").from("asignacion")
    .update({ estado, decidido_por: estado === "propuesta" ? null : u.user?.id ?? null, decidido_en: estado === "propuesta" ? null : new Date().toISOString(), motivo: texto(form, "motivo") || null })
    .eq("id", id).select("proyecto_id, proceso_id, unidad_id");
  if (error || !data?.length) volver(ruta, "error", error ? mensajeError(error) : "Tu rol no permite decidir la matriz.");
  await auditar(data[0].proyecto_id, `asignacion_${estado}`, "asignacion", id, { proceso: data[0].proceso_id, unidad: data[0].unidad_id });
  revalidatePath(ruta);
  volver(ruta, "ok", estado === "confirmada" ? "Ejecutor confirmado." : estado === "descartada" ? "Propuesta descartada." : "Vuelve a estar en propuesta.");
}

/** Confirma de una vez las propuestas de un macroproceso con el puntaje mínimo indicado. */
export async function confirmarPropuestas(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const ids = texto(form, "ids").split(",").filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 2000);
  if (!ids.length) volver(ruta, "error", "No hay propuestas que confirmar.");
  const s = await supa();
  const { data: u } = await s.auth.getUser();
  const { data, error } = await s.schema("procesos").from("asignacion").update({ estado: "confirmada", decidido_por: u.user?.id ?? null, decidido_en: new Date().toISOString() }).in("id", ids).eq("estado", "propuesta").select("id");
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "asignacion_confirmar_varias", "proyecto", proyectoId, { cuantas: data?.length ?? 0 });
  await reevaluar(proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", `${data?.length ?? 0} propuesta(s) confirmada(s).`);
}

export async function agregarEjecutor(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id"), proceso = texto(form, "proceso_id");
  const unidad = await unidadPorNombre(proyectoId, texto(form, "unidad"));
  if (!proceso || !unidad) volver(ruta, "error", "Elige una unidad de la lista (con su nombre oficial).");
  const s = await supa();
  const { data: u } = await s.auth.getUser();
  const { data, error } = await s.schema("procesos").from("asignacion").upsert({
    proyecto_id: proyectoId, proceso_id: proceso, unidad_id: unidad, rol: texto(form, "rol") === "participa" ? "participa" : "ejecuta",
    origen: "manual", estado: "confirmada", decidido_por: u.user?.id ?? null, decidido_en: new Date().toISOString(), motivo: texto(form, "motivo") || null,
  }, { onConflict: "proceso_id,unidad_id,rol" }).select("id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "asignacion_manual", "asignacion", data.id, { proceso, unidad });
  await reevaluar(proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", "Ejecutor agregado y confirmado.");
}

/** Corrige a mano el dueño de un elemento: el cruce con el catálogo ya no lo pisa. Vacío = vuelve a cruzarse solo. */
export async function fijarDueno(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id"), id = texto(form, "id");
  const unidad = await unidadPorNombre(proyectoId, texto(form, "unidad"));
  if (unidad === undefined) volver(ruta, "error", "Elige una unidad de la lista (con su nombre oficial).");
  const s = await supa();
  const { error } = await s.schema("procesos").from("proceso").update({ dueno_unidad_id: unidad || null, dueno_fijado: !!unidad }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  if (!unidad) await cruzarProcesos(s, proyectoId);
  await auditar(proyectoId, "proceso_dueno", "proceso", id, { unidad: unidad || null });
  await reevaluar(proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", unidad ? "Dueño corregido." : "El dueño vuelve a salir de la fuente.");
}
