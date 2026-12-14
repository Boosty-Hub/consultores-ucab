"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { evaluarReglas } from "@/lib/reglas";
import { CAMPOS_CARGO, PLANTILLA_BASE, type PlantillaCargo } from "@/lib/cargos";
import { cruzarCargos, importarItems, listarItems, plantillaDe, type ItemImport } from "@/lib/importar-cargos";

const MAX_LOTE = 8;

/** Paso 1 del importador: qué hay dentro de los documentos elegidos. */
export async function prepararImportacion(proyectoId: string, documentoIds: string[]) {
  if (!documentoIds.length) return { items: [], avisos: ["Elige al menos un documento."] };
  const s = await supa();
  try { return await listarItems(s, proyectoId, documentoIds.slice(0, 200)); }
  catch (e) { return { items: [], avisos: [(e as Error).message] }; }
}

/** Paso 2: lee y guarda un lote (lo llama el navegador una y otra vez, con barra de avance). */
export async function importarLote(proyectoId: string, plantillaId: string | null, items: ItemImport[]) {
  const s = await supa();
  const { plantilla } = await plantillaDe(s, proyectoId, plantillaId);
  return importarItems(s, proyectoId, plantilla, items.slice(0, MAX_LOTE));
}

/** Paso 3: cruce con el catálogo de unidades y rastro en auditoría. */
export async function terminarImportacion(proyectoId: string, resumen: { leidos: number; errores: number; documentos: number }) {
  const s = await supa();
  try {
    const cruce = await cruzarCargos(s, proyectoId);
    await auditar(proyectoId, "cargos_importar", "proyecto", proyectoId, { ...resumen, ...cruce });
    return { ok: true as const, cruce };
  } catch (e) {
    return { ok: false as const, error: (e as Error).message };
  }
}

/** Paso 4 (aparte, para no pasar el límite de tiempo de una petición): reglas de cruce. */
export async function evaluarTrasImportar(proyectoId: string) {
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  const r = await evaluarReglas(s, proyectoId, (p?.config ?? {}) as Record<string, unknown>);
  revalidatePath(`/p`, "layout");
  return r.nuevas;
}

/** Vuelve a cruzar todos los cargos con el catálogo (tras asignar nombres en la bandeja de unidades). */
export async function cruzarAhora(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const s = await supa();
  let r: Awaited<ReturnType<typeof cruzarCargos>>;
  try { r = await cruzarCargos(s, proyectoId); }
  catch (e) { volver(ruta, "error", (e as Error).message); }
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  await evaluarReglas(s, proyectoId, (p?.config ?? {}) as Record<string, unknown>);
  await auditar(proyectoId, "cargos_cruzar", "proyecto", proyectoId, r);
  revalidatePath(ruta);
  volver(ruta, "ok", `Cruce hecho: ${r.conUnidad} de ${r.cargos} cargos con unidad, ${r.conSuperior} con cargo superior, ${r.actualizados} cambiaron. ${r.sinReconocer ? `${r.sinReconocer} nombre(s) de unidad en la bandeja.` : ""}`.trim());
}

export async function editarCargo(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const { data: antes } = await s.schema("org").from("cargo").select("proyecto_id, unidad_id, reporta_a_id").eq("id", id).maybeSingle();
  if (!antes) volver(ruta, "error", "Cargo no encontrado.");
  const unidad = texto(form, "unidad_id") || null;
  const reporta = texto(form, "reporta_a_id") || null;
  if (reporta === id) volver(ruta, "error", "Un cargo no puede reportarse a sí mismo.");
  const titulo = texto(form, "titulo").slice(0, 300);
  if (titulo.length < 2) volver(ruta, "error", "Escribe el título del cargo.");
  const cambios = {
    titulo, nivel: texto(form, "nivel") || null, familia: texto(form, "familia") || null, estado: texto(form, "estado") || "importado",
    unidad_id: unidad, reporta_a_id: reporta,
    // Lo que la persona cambia queda fijado: un nuevo cruce con el catálogo no lo pisa.
    ...(unidad !== antes.unidad_id ? { unidad_fijada: true } : {}),
    ...(reporta !== antes.reporta_a_id ? { reporta_fijado: true } : {}),
    ...(form.get("soltar") === "on" ? { unidad_fijada: false, reporta_fijado: false } : {}),
  };
  const { error } = await s.schema("org").from("cargo").update(cambios).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(antes.proyecto_id, "cargo_editar", "cargo", id, { titulo, unidad, reporta, estado: cambios.estado });
  revalidatePath(ruta);
  volver(ruta, "ok", "Cargo guardado.");
}

export async function eliminarCargo(form: FormData) {
  const ruta = texto(form, "ruta");
  const volverA = texto(form, "volver_a");
  const id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("org").from("cargo").delete().eq("id", id).select("proyecto_id, titulo, archivo");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Solo la PM o el socio eliminan cargos.");
  await auditar(data[0].proyecto_id, "cargo_eliminar", "cargo", id, { titulo: data[0].titulo, archivo: data[0].archivo });
  revalidatePath(volverA);
  volver(volverA, "ok", `Cargo «${data[0].titulo}» eliminado. Si vuelves a importar su documento, regresa.`);
}

/** Guarda la plantilla de lectura (qué etiquetas abren cada campo). Una por proyecto por ahora: «Descripciones de cargo». */
export async function guardarPlantilla(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const id = texto(form, "id") || null;
  const partir = (t: string) => t.split(/[;\n]/).map((x) => x.trim()).filter((x) => x.length >= 2).slice(0, 30);
  const config: PlantillaCargo = {
    campos: CAMPOS_CARGO.map((c) => ({ campo: c.campo, etiquetas: partir(texto(form, `c_${c.campo}`)) })).filter((c) => c.etiquetas.length),
    ignorar: partir(texto(form, "ignorar")),
  };
  if (!config.campos.some((c) => c.campo === "titulo")) volver(ruta, "error", "El título del cargo necesita al menos una etiqueta.");
  const s = await supa();
  const org = s.schema("org").from("plantilla_importacion");
  const { data, error } = id
    ? await org.update({ config }).eq("id", id).select("id").single()
    : await org.insert({ proyecto_id: proyectoId, nombre: "Descripciones de cargo", tipo: "descripcion_cargo", config }).select("id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "plantilla_lectura_guardar", "plantilla_importacion", data.id, { campos: config.campos.length });
  revalidatePath(ruta);
  volver(ruta, "ok", "Plantilla guardada. Las próximas lecturas la usan; para aplicarla a lo ya importado, vuelve a leer los documentos.");
}

export async function restaurarPlantilla(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("org").from("plantilla_importacion").update({ config: PLANTILLA_BASE }).eq("id", id).select("proyecto_id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "plantilla_lectura_guardar", "plantilla_importacion", id, { restaurada: true });
  revalidatePath(ruta);
  volver(ruta, "ok", "Plantilla devuelta a la base.");
}
