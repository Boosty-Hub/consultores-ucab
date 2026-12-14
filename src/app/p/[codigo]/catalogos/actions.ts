"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { aClave, lineas } from "@/lib/datos";
import { TIPOS_CATALOGO } from "@/lib/catalogos";

/** Agrega uno o varios ítems (uno por línea; «Nombre: descripción» opcional). Las claves repetidas se omiten. */
export async function agregarItems(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const tipo = texto(form, "tipo");
  if (!TIPOS_CATALOGO[tipo]) volver(ruta, "error", "Tipo de catálogo desconocido.");
  const filas = lineas(texto(form, "items")).map((l) => {
    const i = l.indexOf(":");
    const nombre = (i > 1 ? l.slice(0, i) : l).trim().slice(0, 160);
    const descripcion = i > 1 ? l.slice(i + 1).trim().slice(0, 1000) || null : null;
    return { nombre, descripcion, clave: aClave(nombre) };
  }).filter((f) => f.nombre.length >= 2 && f.clave);
  if (!filas.length) volver(ruta, "error", "Escribe al menos un nombre (uno por línea).");
  const s = await supa();
  const { data: hay } = await s.schema("core").from("catalogo_proyecto").select("clave, orden").eq("proyecto_id", proyectoId).eq("tipo", tipo);
  const usadas = new Set((hay ?? []).map((h) => h.clave));
  let orden = Math.max(0, ...(hay ?? []).map((h) => h.orden));
  const nuevas = filas.filter((f) => !usadas.has(f.clave) && (usadas.add(f.clave), true))
    .map((f) => ({ proyecto_id: proyectoId, tipo, clave: f.clave, nombre: f.nombre, descripcion: f.descripcion, orden: ++orden }));
  if (!nuevas.length) volver(ruta, "error", "Esos nombres ya están en el catálogo.");
  const { error } = await s.schema("core").from("catalogo_proyecto").insert(nuevas);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "catalogo_agregar", "catalogo", tipo, { tipo, n: nuevas.length });
  revalidatePath(ruta);
  volver(ruta, "ok", `${nuevas.length} agregado(s) a ${TIPOS_CATALOGO[tipo].label.toLowerCase()}${nuevas.length < filas.length ? `; ${filas.length - nuevas.length} ya existían` : ""}.`);
}

export async function editarItem(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const nombre = texto(form, "nombre").slice(0, 160);
  if (nombre.length < 2) volver(ruta, "error", "El nombre necesita al menos 2 letras.");
  const orden = Number(texto(form, "orden")) || 0;
  const s = await supa();
  const { data, error } = await s.schema("core").from("catalogo_proyecto")
    .update({ nombre, descripcion: texto(form, "descripcion").slice(0, 1000) || null, orden, activo: form.get("activo") === "on" })
    .eq("id", id).select("proyecto_id, tipo, clave").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "catalogo_editar", "catalogo", id, { tipo: data.tipo, clave: data.clave });
  revalidatePath(ruta);
  volver(ruta, "ok", "Guardado.");
}

/** Borra un ítem que nadie usa; si está en uso, hay que desactivarlo. */
export async function eliminarItem(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const { data: it } = await s.schema("core").from("catalogo_proyecto").select("proyecto_id, tipo, clave").eq("id", id).maybeSingle();
  if (!it) volver(ruta, "error", "No encontrado.");
  if (it.tipo === "tipo_unidad") {
    const { count } = await s.schema("org").from("unidad").select("id", { count: "exact", head: true }).eq("proyecto_id", it.proyecto_id).eq("tipo", it.clave);
    if (count) volver(ruta, "error", `Hay ${count} unidad(es) con este tipo: desactívalo en lugar de borrarlo.`);
  }
  const { error } = await s.schema("core").from("catalogo_proyecto").delete().eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(it.proyecto_id, "catalogo_eliminar", "catalogo", id, { tipo: it.tipo, clave: it.clave });
  revalidatePath(ruta);
  volver(ruta, "ok", "Eliminado.");
}
