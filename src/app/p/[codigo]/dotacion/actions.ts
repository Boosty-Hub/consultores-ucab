"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { evaluarReglas } from "@/lib/reglas";
import { CAMPOS_TABLA, type ConfigTabla } from "@/lib/dotacion";
import { abrirDocumento, cruzarDotacion, procesarTabla } from "@/lib/importar-tablas";

const campos = new Set(CAMPOS_TABLA.map((c) => c.clave));
const Config = z.object({
  hojas: z.array(z.string().max(200)).min(1, "Elige al menos una hoja.").max(200),
  fila_encabezado: z.number().int().min(1).max(500).nullable(),
  columnas: z.array(z.object({ indice: z.number().int().min(0).max(200), encabezado: z.string().max(300), campo: z.string().refine((c) => campos.has(c), "Campo desconocido.") })).max(200),
  periodo: z.object({ origen: z.enum(["columna", "hoja", "fijo", "ninguno"]), valor: z.string().max(60).optional() }),
  ignorar: z.array(z.string().max(60)).max(30),
  rellenar: z.boolean(),
});
const limpiar = (cfg: ConfigTabla) => Config.parse(cfg) as ConfigTabla;
const fallo = (e: unknown) => ({ ok: false as const, error: e instanceof z.ZodError ? e.issues[0]?.message ?? "Mapeo inválido." : (e as Error).message });

/** Paso 1: hojas, encabezados y sugerencia de mapeo; también las plantillas guardadas y la última lectura de ese documento. */
export async function abrirTabla(proyectoId: string, documentoId: string, filaFija: number | null) {
  const s = await supa();
  try {
    const [r, { data: pls }, { data: previas }] = await Promise.all([
      abrirDocumento(s, proyectoId, documentoId, filaFija),
      s.schema("org").from("plantilla_importacion").select("id, nombre, config").eq("proyecto_id", proyectoId).eq("tipo", "tabla_dotacion").order("nombre"),
      s.schema("org").from("importacion_tabla").select("id, hojas, config, plantilla_id, actualizado_en").eq("documento_id", documentoId).order("actualizado_en", { ascending: false }),
    ]);
    return { ok: true as const, ...r, plantillas: (pls ?? []) as { id: string; nombre: string; config: ConfigTabla }[], previas: (previas ?? []) as { id: string; hojas: string[]; config: ConfigTabla; plantilla_id: string | null; actualizado_en: string }[] };
  } catch (e) { return fallo(e); }
}

/** Paso 2: vista previa con el mapeo, sin guardar nada. */
export async function vistaPrevia(proyectoId: string, documentoId: string, cfg: ConfigTabla) {
  const s = await supa();
  try { return { ok: true as const, ...(await procesarTabla(s, proyectoId, documentoId, limpiar(cfg), false, null)) }; }
  catch (e) { return fallo(e); }
}

/** Paso 3: guarda los datos (reemplaza la lectura anterior de las mismas hojas), cruza con el catálogo y deja rastro. */
export async function importarTabla(proyectoId: string, documentoId: string, cfg: ConfigTabla, plantilla: { id: string | null; nombre: string }) {
  const s = await supa();
  try {
    const c = limpiar(cfg);
    let plantillaId = plantilla.id;
    const nombre = plantilla.nombre.trim().slice(0, 120);
    if (nombre.length >= 2) {
      // El mapeo se guarda sin las hojas: sirve para otro archivo con las mismas columnas, en este proyecto o (copiando) en otro.
      const guardada = { columnas: c.columnas, periodo: c.periodo, ignorar: c.ignorar, rellenar: c.rellenar, fila_encabezado: c.fila_encabezado, hojas: c.hojas };
      const { data, error } = await s.schema("org").from("plantilla_importacion")
        .upsert({ proyecto_id: proyectoId, nombre, tipo: "tabla_dotacion", config: guardada }, { onConflict: "proyecto_id,nombre" }).select("id").single();
      if (error) throw new Error(mensajeError(error));
      plantillaId = data.id;
    }
    const r = await procesarTabla(s, proyectoId, documentoId, c, true, plantillaId);
    const cruce = await cruzarDotacion(s, proyectoId);
    await auditar(proyectoId, "dotacion_importar", "importacion_tabla", r.importacionId!, { documento: documentoId, hojas: c.hojas.length, filas: r.vista.filas, datos_tabla: r.vista.datos, plantilla: nombre || null, cruce });
    return { ok: true as const, vista: r.vista, cruce };
  } catch (e) { return fallo(e); }
}

/** Aparte, para no pasar el límite de tiempo de una petición: reglas de cruce. */
export async function evaluarTrasTabla(proyectoId: string) {
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  const r = await evaluarReglas(s, proyectoId, (p?.config ?? {}) as Record<string, unknown>);
  revalidatePath(`/p`, "layout");
  return r.nuevas;
}

export async function cruzarDotacionAhora(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const s = await supa();
  let r: Awaited<ReturnType<typeof cruzarDotacion>>;
  try { r = await cruzarDotacion(s, proyectoId); }
  catch (e) { volver(ruta, "error", (e as Error).message); }
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  await evaluarReglas(s, proyectoId, (p?.config ?? {}) as Record<string, unknown>);
  await auditar(proyectoId, "dotacion_cruzar", "proyecto", proyectoId, r);
  revalidatePath(ruta);
  volver(ruta, "ok", `Cruce hecho: ${r.conUnidad} de ${r.datos} datos con unidad y ${r.conCargo} con su descripción de cargo. ${r.sinReconocer ? `${r.sinReconocer} nombre(s) de unidad en la bandeja.` : ""}`.trim());
}

export async function eliminarImportacion(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("org").from("importacion_tabla").delete().eq("id", id).select("proyecto_id, documento_id, hojas");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Solo la PM o el socio eliminan lecturas de tablas.");
  await auditar(data[0].proyecto_id, "dotacion_eliminar", "importacion_tabla", id, { documento: data[0].documento_id, hojas: data[0].hojas });
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", data[0].proyecto_id).maybeSingle();
  await evaluarReglas(s, data[0].proyecto_id, (p?.config ?? {}) as Record<string, unknown>);
  revalidatePath(ruta);
  volver(ruta, "ok", "Lectura eliminada con sus datos. El documento sigue en Documentos.");
}

export async function eliminarPlantillaTabla(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("org").from("plantilla_importacion").delete().eq("id", id).eq("tipo", "tabla_dotacion").select("proyecto_id, nombre");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Solo la PM o el socio eliminan plantillas.");
  await auditar(data[0].proyecto_id, "plantilla_tabla_eliminar", "plantilla_importacion", id, { nombre: data[0].nombre });
  revalidatePath(ruta);
  volver(ruta, "ok", `Plantilla «${data[0].nombre}» eliminada.`);
}
