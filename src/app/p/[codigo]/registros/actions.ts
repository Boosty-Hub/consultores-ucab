"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { evaluarReglas } from "@/lib/reglas";
import { ENTIDADES, ES_ENTIDAD, type ConfigRegistros, type Entidad } from "@/lib/registros-campos";
import { abrirTablaRegistros, cruzarRegistros, guardarRegistros, leerEntradaRegistros, resolutorRegistros, vistaRegistros } from "@/lib/registros";

/**
 * Acciones comunes a todos los registros de gestión (indicadores, cartera, demanda, normativa, estudios de carga,
 * referentes y condicionantes): importar una fuente, volver a cruzarla, eliminarla.
 */
const Config = z.object({
  hoja: z.string().min(1).max(200),
  fila_encabezado: z.number().int().min(1).max(500).nullable(),
  columnas: z.array(z.object({ indice: z.number().int().min(0).max(300), encabezado: z.string().max(300), campo: z.string().max(40) })).max(300),
  fijos: z.record(z.string().max(40), z.string().max(200)),
  rellenar: z.boolean(),
  subtotales: z.boolean(),
});
const Entrada = z.discriminatedUnion("tipo", [
  z.object({ tipo: z.literal("tabla"), documentoId: z.uuid(), cfg: Config }),
  z.object({ tipo: z.literal("lista"), texto: z.string().min(3, "Pega al menos una línea.").max(500_000) }),
]);
export type EntradaRegistros = z.infer<typeof Entrada>;
const fallo = (e: unknown) => ({ ok: false as const, error: e instanceof z.ZodError ? e.issues[0]?.message ?? "Datos inválidos." : (e as Error).message });

function entidadValida(x: string): Entidad {
  if (!ES_ENTIDAD(x)) throw new Error("Tipo de registro desconocido.");
  return x;
}
function validarCampos(entidad: Entidad, e: EntradaRegistros) {
  if (e.tipo !== "tabla") return;
  const claves = new Set(["", ...ENTIDADES[entidad].campos.map((c) => c.clave)]);
  for (const c of e.cfg.columnas) if (!claves.has(c.campo)) throw new Error(`Campo desconocido: ${c.campo}.`);
  for (const k of Object.keys(e.cfg.fijos)) if (!claves.has(k)) throw new Error(`Campo desconocido: ${k}.`);
}

async function reevaluar(proyectoId: string) {
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  return evaluarReglas(s, proyectoId, (p?.config ?? {}) as Record<string, unknown>);
}

/** Paso 1 (tabla): hojas, encabezados, sugerencia de mapeo, plantillas de la entidad y la última lectura del mismo archivo. */
export async function abrirTablaR(proyectoId: string, entidadTxt: string, documentoId: string, filaFija: number | null) {
  const s = await supa();
  try {
    const entidad = entidadValida(entidadTxt);
    const [r, { data: pls }, { data: previa }] = await Promise.all([
      abrirTablaRegistros(s, proyectoId, entidad, documentoId, filaFija),
      s.schema("org").from("plantilla_importacion").select("id, nombre, config").eq("proyecto_id", proyectoId).eq("tipo", "tabla_registros").order("nombre"),
      s.schema("gestion").from("fuente").select("id, nombre, config, parametros").eq("proyecto_id", proyectoId).eq("entidad", entidad).eq("documento_id", documentoId).eq("origen", "tabla").order("actualizado_en", { ascending: false }).limit(1).maybeSingle(),
    ]);
    const plantillas = ((pls ?? []) as { id: string; nombre: string; config: ConfigRegistros & { entidad?: string } }[]).filter((p) => p.config.entidad === entidad);
    return { ok: true as const, ...r, plantillas, previa: previa as { id: string; nombre: string; config: ConfigRegistros; parametros: Record<string, number> } | null };
  } catch (e) { return fallo(e); }
}

export async function vistaPreviaR(proyectoId: string, entidadTxt: string, entrada: EntradaRegistros) {
  const s = await supa();
  try {
    const entidad = entidadValida(entidadTxt);
    const e = Entrada.parse(entrada);
    validarCampos(entidad, e);
    const R = await resolutorRegistros(s, proyectoId);
    const l = await leerEntradaRegistros(s, proyectoId, entidad, e, R);
    return { ok: true as const, vista: vistaRegistros(l, R) };
  } catch (e) { return fallo(e); }
}

/** Guarda la fuente (o la reemplaza si ya hay una con ese nombre), cruza con Unidades y Procesos y deja rastro. */
export async function importarR(proyectoId: string, entidadTxt: string, entrada: EntradaRegistros, meta: { nombre: string; documentoId: string | null; plantilla: string; parametros: Record<string, number> }) {
  const s = await supa();
  const g = s.schema("gestion");
  try {
    const entidad = entidadValida(entidadTxt);
    const def = ENTIDADES[entidad];
    const e = Entrada.parse(entrada);
    validarCampos(entidad, e);
    const nombre = meta.nombre.trim().slice(0, 200);
    if (nombre.length < 2) throw new Error("Ponle un nombre a la fuente (por ejemplo, el título del archivo).");
    const parametros: Record<string, number> = {};
    for (const p of def.parametros ?? []) {
      const v = Number(meta.parametros[p.clave]);
      if (!(v > 0)) throw new Error(`Falta «${p.nombre}».`);
      parametros[p.clave] = v;
    }
    const R = await resolutorRegistros(s, proyectoId);
    const l = await leerEntradaRegistros(s, proyectoId, entidad, e, R);
    if (!l.registros.length) throw new Error("No se leyó ninguna fila: revisa el mapeo o la lista.");
    const plantilla = meta.plantilla.trim().slice(0, 120);
    if (e.tipo === "tabla" && plantilla.length >= 2) {
      const { error } = await s.schema("org").from("plantilla_importacion").upsert({ proyecto_id: proyectoId, nombre: plantilla, tipo: "tabla_registros", config: { ...e.cfg, entidad } }, { onConflict: "proyecto_id,nombre" });
      if (error) throw new Error(mensajeError(error));
    }
    const { data: f, error } = await g.from("fuente").upsert({
      proyecto_id: proyectoId, entidad, nombre, documento_id: e.tipo === "tabla" ? e.documentoId : meta.documentoId || null, origen: e.tipo,
      config: e.tipo === "tabla" ? e.cfg : { texto: e.texto }, parametros, totales_control: l.control === null ? {} : { cantidad: l.control }, filas: l.registros.length,
    }, { onConflict: "proyecto_id,entidad,nombre" }).select("id").single();
    if (error) throw new Error(mensajeError(error));
    const n = await guardarRegistros(s, proyectoId, entidad, f.id, l, R);
    const cruce = await cruzarRegistros(s, proyectoId, entidad);
    const vista = vistaRegistros(l, R);
    await auditar(proyectoId, "registros_importar", "fuente_registros", f.id, { entidad, nombre, origen: e.tipo, registros: n, cantidad: vista.cantidad, control: l.control, subtotales: l.subtotales, cruce });
    revalidatePath(`/p`, "layout");
    return { ok: true as const, registros: n, vista, cruce, fuenteId: f.id as string };
  } catch (err) { return fallo(err); }
}

export async function evaluarTrasR(proyectoId: string) {
  const r = await reevaluar(proyectoId);
  revalidatePath(`/p`, "layout");
  return r.nuevas;
}

export async function eliminarFuenteR(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("gestion").from("fuente").delete().eq("id", id).select("proyecto_id, nombre, entidad");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Solo la PM o el socio eliminan fuentes.");
  await auditar(data[0].proyecto_id, "registros_eliminar", "fuente_registros", id, { nombre: data[0].nombre, entidad: data[0].entidad });
  await reevaluar(data[0].proyecto_id);
  revalidatePath(ruta);
  volver(ruta, "ok", `Fuente «${data[0].nombre}» eliminada con sus filas.`);
}

export async function cruzarR(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const entidades = texto(form, "entidades").split(",").filter(ES_ENTIDAD);
  const s = await supa();
  const res: Record<string, unknown> = {};
  try { for (const e of entidades) res[e] = await cruzarRegistros(s, proyectoId, e); } catch (e) { volver(ruta, "error", (e as Error).message); }
  await reevaluar(proyectoId);
  await auditar(proyectoId, "registros_cruzar", "proyecto", proyectoId, res);
  revalidatePath(ruta);
  const total = Object.values(res).reduce<number>((a, r) => a + ((r as { actualizados: number }).actualizados ?? 0), 0);
  volver(ruta, "ok", `Cruce hecho: ${total} fila(s) actualizada(s) con Unidades y Procesos.`);
}

/** Campos que el proyecto exige a cada indicador (los que falten se piden al cliente). */
export async function guardarObligatorios(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const validos = new Set(ENTIDADES.indicador.campos.map((c) => c.clave));
  const elegidos = form.getAll("campo").map(String).filter((c) => validos.has(c));
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).single();
  const config = (p?.config ?? {}) as Record<string, unknown>;
  const reg = (config.registros ?? {}) as Record<string, Record<string, unknown>>;
  const { data, error } = await s.schema("core").from("proyecto").update({ config: { ...config, registros: { ...reg, indicador: { ...(reg.indicador ?? {}), obligatorios: elegidos } } } }).eq("id", proyectoId).select("id");
  if (error || !data?.length) volver(ruta, "error", error ? mensajeError(error) : "Solo la PM o el socio cambian la configuración del proyecto.");
  await auditar(proyectoId, "indicadores_obligatorios", "proyecto", proyectoId, { obligatorios: elegidos });
  await reevaluar(proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", "Campos obligatorios de los indicadores guardados.");
}

/** Convierte lo que les falta a los indicadores en solicitudes al cliente (una por indicador, en el bloque elegido). */
export async function pedirFaltantes(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id"), bloque = texto(form, "bloque");
  if (!/^[A-F]$/.test(bloque)) volver(ruta, "error", "Elige el bloque del checklist.");
  const items = form.getAll("item").map(String).map((x) => x.trim()).filter((x) => x.length >= 5).slice(0, 200);
  if (!items.length) volver(ruta, "error", "No hay indicadores con datos faltantes.");
  const s = await supa();
  const ev = s.schema("evidencia");
  const { data: ya } = await ev.from("requerimiento").select("descripcion").eq("proyecto_id", proyectoId);
  const hay = new Set((ya ?? []).map((r) => r.descripcion as string));
  const nuevos = items.filter((x) => !hay.has(x));
  if (!nuevos.length) volver(ruta, "ok", "Esas solicitudes ya estaban en el checklist de Documentos.");
  const { data: ult } = await ev.from("requerimiento").select("orden").eq("proyecto_id", proyectoId).eq("bloque", bloque).order("orden", { ascending: false }).limit(1).maybeSingle();
  const base = ult?.orden ?? 0;
  const { error } = await ev.from("requerimiento").insert(nuevos.map((descripcion, i) => ({ proyecto_id: proyectoId, bloque, orden: base + i + 1, descripcion })) as never);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "indicadores_pedir", "requerimiento", proyectoId, { bloque, n: nuevos.length });
  revalidatePath(ruta);
  volver(ruta, "ok", `${nuevos.length} solicitud(es) agregada(s) al bloque ${bloque} de Documentos.`);
}

/** Con qué dato de las tablas de dotación se compara un indicador (la regla avisa si no cuadran). */
export async function fijarCalculo(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id");
  const medida = texto(form, "medida"), tabla = texto(form, "tabla"), agregado = texto(form, "agregado");
  // «tabla» llega como «<id de la lectura>|<hoja>» (hoja vacía = todas las hojas de la lectura).
  const [tablaId, hoja] = tabla.split("|");
  const calculo = medida && tablaId ? { medida, tabla_id: tablaId, hoja: hoja || null, agregado: ["suma", "promedio", "ultimo"].includes(agregado) ? agregado : "suma" } : null;
  const s = await supa();
  const { data, error } = await s.schema("gestion").from("registro").update({ calculo }).eq("id", id).select("proyecto_id, nombre");
  if (error || !data?.length) volver(ruta, "error", error ? mensajeError(error) : "No se pudo guardar.");
  await auditar(data[0].proyecto_id, "indicador_calculo", "registro", id, { nombre: data[0].nombre, calculo });
  await reevaluar(data[0].proyecto_id);
  revalidatePath(ruta);
  volver(ruta, "ok", calculo ? `«${data[0].nombre}» se compara ahora con las tablas de dotación.` : `«${data[0].nombre}» ya no se compara.`);
}

/** Corrige un parámetro de una fuente (las horas efectivas de un estudio de carga). */
export async function guardarParametros(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id");
  const horas = Number(texto(form, "horas_mes").replace(",", "."));
  if (!(horas > 0 && horas < 400)) volver(ruta, "error", "Las horas efectivas al mes deben estar entre 1 y 400.");
  const s = await supa();
  const { data, error } = await s.schema("gestion").from("fuente").update({ parametros: { horas_mes: horas } }).eq("id", id).select("proyecto_id, nombre");
  if (error || !data?.length) volver(ruta, "error", error ? mensajeError(error) : "No se pudo guardar.");
  await auditar(data[0].proyecto_id, "registros_parametros", "fuente_registros", id, { nombre: data[0].nombre, horas_mes: horas });
  await reevaluar(data[0].proyecto_id);
  revalidatePath(ruta);
  volver(ruta, "ok", `Horas efectivas de «${data[0].nombre}»: ${horas} al mes.`);
}
