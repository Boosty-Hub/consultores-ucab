"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { lineas } from "@/lib/datos";
import { normalizar } from "@/lib/unidades";

const codigoDe = (t: string) => t.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 16) || null;

function base(form: FormData) {
  return { ruta: texto(form, "ruta"), proyectoId: texto(form, "proyecto_id") };
}

export async function crearUnidad(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const nombre = texto(form, "nombre").slice(0, 200);
  if (nombre.length < 2) volver(ruta, "error", "Escribe el nombre de la unidad.");
  const s = await supa();
  const { data: ya } = await s.schema("org").rpc("resolver", { p_proyecto: proyectoId, p_texto: nombre, p_fuente: null });
  if (ya) volver(ruta, "error", "Esa unidad ya está en el catálogo (por su nombre o por un alias).");
  const { data, error } = await s.schema("org").from("unidad").insert({
    proyecto_id: proyectoId, nombre, codigo: codigoDe(texto(form, "codigo")), tipo: texto(form, "tipo") || null,
    padre_id: texto(form, "padre_id") || null, area_id: texto(form, "area_id") || null, fuente: texto(form, "fuente").slice(0, 300) || null,
  }).select("id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await limpiarPendiente(proyectoId, nombre, data.id);
  await auditar(proyectoId, "unidad_crear", "unidad", data.id, { nombre });
  revalidatePath(ruta);
  volver(ruta, "ok", `Unidad «${nombre}» agregada.`);
}

/** Si el nombre estaba en la bandeja (lo dejó resolver() al probarlo), queda asignado a la unidad nueva. */
async function limpiarPendiente(proyectoId: string, nombre: string, unidadId: string) {
  const s = await supa();
  await s.schema("org").from("alias_pendiente")
    .update({ estado: "asignado", unidad_id: unidadId, resuelto_en: new Date().toISOString() })
    .eq("proyecto_id", proyectoId).eq("normalizado", normalizar(nombre)).eq("estado", "pendiente");
}

/**
 * Carga varias unidades pegadas desde Excel o escritas a mano, una por línea:
 *   Nombre | Tipo | Unidad superior | Código        (separador «|» o tabulador; solo el nombre es obligatorio)
 * El tipo se busca en el catálogo de tipos de unidad (por nombre o clave). La superior se busca entre las líneas
 * anteriores y en el catálogo (nombre o alias); si no aparece, queda en la bandeja de nombres sin reconocer.
 */
export async function cargarUnidades(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const fuente = texto(form, "fuente").slice(0, 300) || null;
  const filas = lineas(texto(form, "filas")).map((l) => l.split(/\t|\|/).map((x) => x.trim()));
  if (!filas.length) volver(ruta, "error", "Pega al menos una línea.");
  const s = await supa();
  const [{ data: tipos }, { data: existentes }, { data: alias }] = await Promise.all([
    s.schema("core").from("catalogo_proyecto").select("clave, nombre").eq("proyecto_id", proyectoId).eq("tipo", "tipo_unidad"),
    s.schema("org").from("unidad").select("id, nombre_norm, orden").eq("proyecto_id", proyectoId),
    s.schema("org").from("alias").select("unidad_id, normalizado").eq("proyecto_id", proyectoId),
  ]);
  const tipoDe = new Map<string, string>();
  for (const t of tipos ?? []) { tipoDe.set(normalizar(t.nombre), t.clave); tipoDe.set(normalizar(t.clave), t.clave); }
  const conocido = new Map<string, string>();
  for (const u of existentes ?? []) conocido.set(u.nombre_norm, u.id);
  for (const a of alias ?? []) if (!conocido.has(a.normalizado)) conocido.set(a.normalizado, a.unidad_id);
  let orden = Math.max(0, ...(existentes ?? []).map((u) => u.orden));
  const r = { nuevas: 0, repetidas: 0, sinTipo: new Set<string>(), sinSuperior: 0, errores: [] as string[] };

  for (const [nombre, tipoTxt = "", superior = "", cod = ""] of filas) {
    if (!nombre || nombre.length < 2) continue;
    const norm = normalizar(nombre);
    if (conocido.has(norm)) { r.repetidas++; continue; }
    let tipo: string | null = null;
    if (tipoTxt) { tipo = tipoDe.get(normalizar(tipoTxt)) ?? null; if (!tipo) r.sinTipo.add(tipoTxt); }
    let padre: string | null = null;
    if (superior) {
      padre = conocido.get(normalizar(superior)) ?? null;
      if (!padre) {
        const { data: res } = await s.schema("org").rpc("resolver", { p_proyecto: proyectoId, p_texto: superior, p_fuente: fuente ?? "Carga de unidades" });
        padre = (res as string | null) ?? null;
        if (!padre) r.sinSuperior++;
      }
    }
    const { data, error } = await s.schema("org").from("unidad").insert({
      proyecto_id: proyectoId, nombre: nombre.slice(0, 200), tipo, padre_id: padre, codigo: codigoDe(cod), fuente, orden: ++orden,
    }).select("id").single();
    if (error) { r.errores.push(`${nombre}: ${mensajeError(error)}`); continue; }
    conocido.set(norm, data.id);
    await limpiarPendiente(proyectoId, nombre, data.id);
    r.nuevas++;
  }
  await auditar(proyectoId, "unidad_cargar", "unidad", proyectoId, { nuevas: r.nuevas, repetidas: r.repetidas, fuente });
  revalidatePath(ruta);
  const partes = [`${r.nuevas} unidad(es) nuevas`];
  if (r.repetidas) partes.push(`${r.repetidas} ya estaban`);
  if (r.sinSuperior) partes.push(`${r.sinSuperior} con superior sin reconocer (quedó en la bandeja)`);
  if (r.sinTipo.size) partes.push(`tipos que no están en el catálogo: ${[...r.sinTipo].slice(0, 5).join(", ")}`);
  if (r.errores.length) partes.push(`errores: ${r.errores.slice(0, 3).join("; ")}`);
  volver(ruta, r.errores.length && !r.nuevas ? "error" : "ok", partes.join(" · ") + ".");
}

/** Pasa una lista de nombres (copiados de cualquier documento) por el catálogo: lo que no reconoce va a la bandeja. */
export async function probarNombres(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const fuente = texto(form, "fuente").slice(0, 300) || null;
  const nombres = [...new Set(lineas(texto(form, "nombres")).map((n) => n.slice(0, 300)))].filter((n) => n.length >= 2);
  if (!nombres.length) volver(ruta, "error", "Pega al menos un nombre (uno por línea).");
  const s = await supa();
  let ok = 0;
  for (const n of nombres) {
    const { data, error } = await s.schema("org").rpc("resolver", { p_proyecto: proyectoId, p_texto: n, p_fuente: fuente });
    if (error) volver(ruta, "error", mensajeError(error));
    if (data) ok++;
  }
  await auditar(proyectoId, "unidad_probar_nombres", "unidad", proyectoId, { total: nombres.length, reconocidos: ok, fuente });
  revalidatePath(ruta);
  volver(ruta, "ok", `${ok} de ${nombres.length} nombres reconocidos${nombres.length - ok ? `; ${nombres.length - ok} quedaron en la bandeja para asignarlos` : ""}.`);
}

export async function asignarPendiente(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const id = texto(form, "id");
  const unidad = texto(form, "unidad_id");
  if (!unidad) volver(ruta, "error", "Elige la unidad a la que corresponde ese nombre.");
  const s = await supa();
  const { error } = await s.schema("org").rpc("asignar_pendiente", { p_pendiente: id, p_unidad: unidad });
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "alias_asignar", "alias_pendiente", id, { unidad });
  revalidatePath(ruta);
  volver(ruta, "ok", "Nombre asignado: la próxima vez se reconocerá solo.");
}

export async function ignorarPendiente(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const id = texto(form, "id");
  const s = await supa();
  const { error } = await s.schema("org").from("alias_pendiente").update({ estado: "ignorado", resuelto_en: new Date().toISOString() }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "alias_ignorar", "alias_pendiente", id);
  revalidatePath(ruta);
  volver(ruta, "ok", "Nombre ignorado.");
}

/** Crea una unidad nueva a partir de un nombre de la bandeja. */
export async function crearDesdePendiente(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const id = texto(form, "id");
  const s = await supa();
  const { data: p } = await s.schema("org").from("alias_pendiente").select("texto, fuente").eq("id", id).maybeSingle();
  if (!p) volver(ruta, "error", "No encontrado.");
  const { data, error } = await s.schema("org").from("unidad").insert({ proyecto_id: proyectoId, nombre: p.texto, fuente: p.fuente }).select("id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await s.schema("org").from("alias_pendiente").update({ estado: "asignado", unidad_id: data.id, resuelto_en: new Date().toISOString() }).eq("id", id);
  await auditar(proyectoId, "unidad_crear", "unidad", data.id, { nombre: p.texto, desde: "bandeja" });
  revalidatePath(ruta);
  volver(ruta, "ok", `Unidad «${p.texto}» creada. Complétale tipo y superior.`);
}

export async function editarUnidad(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const id = texto(form, "id");
  const nombre = texto(form, "nombre").slice(0, 200);
  if (nombre.length < 2) volver(ruta, "error", "El nombre necesita al menos 2 letras.");
  const s = await supa();
  const { error } = await s.schema("org").from("unidad").update({
    nombre, codigo: codigoDe(texto(form, "codigo")), tipo: texto(form, "tipo") || null, padre_id: texto(form, "padre_id") || null,
    area_id: texto(form, "area_id") || null, fuente: texto(form, "fuente").slice(0, 300) || null, activa: form.get("activa") === "on",
  }).eq("id", id);
  if (error) volver(ruta, "error", error.code === "23505" ? "Ese código ya lo usa otra unidad." : mensajeError(error));
  await auditar(proyectoId, "unidad_editar", "unidad", id, { nombre });
  revalidatePath(ruta);
  volver(ruta, "ok", "Unidad guardada.");
}

export async function agregarAlias(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const unidad = texto(form, "unidad_id");
  const nombres = lineas(texto(form, "alias")).filter((n) => n.length >= 2);
  if (!nombres.length) volver(ruta, "error", "Escribe al menos un nombre alternativo.");
  const s = await supa();
  let n = 0;
  for (const t of nombres) {
    const { error } = await s.schema("org").from("alias").upsert({ proyecto_id: proyectoId, unidad_id: unidad, texto: t.slice(0, 300), fuente: texto(form, "fuente").slice(0, 300) || null }, { onConflict: "proyecto_id,normalizado", ignoreDuplicates: true });
    if (error) volver(ruta, "error", mensajeError(error));
    await limpiarPendiente(proyectoId, t, unidad);
    n++;
  }
  await auditar(proyectoId, "alias_agregar", "unidad", unidad, { n });
  revalidatePath(ruta);
  volver(ruta, "ok", `${n} nombre(s) alternativo(s) guardado(s).`);
}

export async function eliminarAlias(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const id = texto(form, "id");
  const s = await supa();
  const { error } = await s.schema("org").from("alias").delete().eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "alias_eliminar", "alias", id);
  revalidatePath(ruta);
  volver(ruta, "ok", "Nombre alternativo eliminado.");
}

export async function eliminarUnidad(form: FormData) {
  const { proyectoId } = base(form);
  const id = texto(form, "id");
  const lista = texto(form, "lista");
  const s = await supa();
  const { data, error } = await s.schema("org").from("unidad").delete().eq("id", id).select("nombre").single();
  if (error) volver(texto(form, "ruta"), "error", mensajeError(error));
  await auditar(proyectoId, "unidad_eliminar", "unidad", id, { nombre: data.nombre });
  revalidatePath(lista);
  volver(lista, "ok", `Unidad «${data.nombre}» eliminada; sus dependientes quedaron sin superior.`);
}

/** Acepta de una vez todas las sugerencias de la bandeja (la unidad más parecida que propuso el importador). */
export async function aceptarSugerencias(form: FormData) {
  const { ruta, proyectoId } = base(form);
  const s = await supa();
  const { data } = await s.schema("org").from("alias_pendiente").select("id, sugerida_id").eq("proyecto_id", proyectoId).eq("estado", "pendiente").not("sugerida_id", "is", null);
  let n = 0;
  const errores: string[] = [];
  for (const x of data ?? []) {
    const { error } = await s.schema("org").rpc("asignar_pendiente", { p_pendiente: x.id, p_unidad: x.sugerida_id });
    if (error) errores.push(mensajeError(error)); else n++;
  }
  await auditar(proyectoId, "alias_sugerencias", "proyecto", proyectoId, { aceptadas: n, errores: errores.length });
  revalidatePath(ruta);
  if (errores.length) volver(ruta, "error", `${n} aceptadas; ${errores.length} con error: ${errores[0]}`);
  volver(ruta, "ok", `${n} sugerencia(s) aceptadas. Si hay cargos importados, usa «Volver a cruzar con Unidades» en Cargos.`);
}
