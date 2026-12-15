"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";

const uuid = (v: string) => (/^[0-9a-f-]{36}$/.test(v) ? v : null);

/** Crea un escenario copiando la estructura actual o la de otro escenario. */
export async function crearEscenario(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyecto = texto(form, "proyecto_id");
  const nombre = texto(form, "nombre");
  if (nombre.length < 2) volver(ruta, "error", "Ponle un nombre al escenario.");
  const base = uuid(texto(form, "base_id"));
  const s = await supa();
  const { data, error } = await s.schema("org").rpc("escenario_crear", { p_proyecto: proyecto, p_nombre: nombre, p_descripcion: texto(form, "descripcion"), p_base: base });
  if (error) volver(ruta, "error", mensajeError(error));
  const id = data as string;
  await auditar(proyecto, "crear_escenario", "escenario", id, { nombre, base: base ?? "actual" });
  redirect(`${texto(form, "base_ruta")}/${id}?ok=${encodeURIComponent(`Escenario «${nombre}» creado: es una copia, la estructura actual no cambia.`)}`);
}

/** Nombre y descripción del escenario. */
export async function editarEscenario(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "escenario_id");
  const nombre = texto(form, "nombre");
  if (nombre.length < 2) volver(ruta, "error", "El nombre es obligatorio.");
  const s = await supa();
  const { error } = await s.schema("org").from("escenario").update({ nombre, descripcion: texto(form, "descripcion") || null }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "editar_escenario", "escenario", id, { nombre });
  revalidatePath(ruta);
  volver(ruta, "ok", "Escenario actualizado.");
}

/** Borrador, en revisión, congelado (no admite cambios) o descartado. Congelar, descartar y reabrir: PM. */
export async function estadoEscenario(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "escenario_id");
  const estado = texto(form, "estado");
  const s = await supa();
  const { error } = await s.schema("org").rpc("escenario_estado", { p_escenario: id, p_estado: estado });
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "estado_escenario", "escenario", id, { estado });
  revalidatePath(ruta);
  volver(ruta, "ok", { borrador: "El escenario vuelve a borrador.", en_revision: "Escenario en revisión.", congelado: "Escenario congelado: ya no admite cambios.", descartado: "Escenario descartado." }[estado] ?? "Estado actualizado.");
}

/** Borra un escenario (solo PM, por la RLS). La estructura actual no se toca. */
export async function eliminarEscenario(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "escenario_id");
  const s = await supa();
  const { data, error } = await s.schema("org").from("escenario").delete().eq("id", id).select("codigo, nombre");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Tu rol no permite borrar escenarios.");
  await auditar(texto(form, "proyecto_id"), "eliminar_escenario", "escenario", id, { codigo: data[0].codigo, nombre: data[0].nombre });
  redirect(`${texto(form, "lista")}?ok=${encodeURIComponent(`Escenario ${data[0].codigo} borrado.`)}`);
}

// ───────────── cambios sobre las unidades del escenario (cada uno queda en el registro con su motivo) ─────────────

async function cambio(form: FormData, fn: string, args: Record<string, unknown>, accion: string, ok: string, sel?: string | null) {
  const ruta = texto(form, "ruta");
  const s = await supa();
  const { data, error } = await s.schema("org").rpc(fn, args);
  if (error) volver(ruta, "error", mensajeError(error));
  const unidad = sel === undefined ? texto(form, "unidad_id") : sel ?? (data as string | null);
  await auditar(texto(form, "proyecto_id"), accion, "escenario", texto(form, "escenario_id"), { unidad, ...args });
  const [camino, query = ""] = ruta.split("?");
  revalidatePath(camino);
  const q = new URLSearchParams(query);
  q.delete("ok"); q.delete("error");
  if (unidad) q.set("sel", unidad); else q.delete("sel");
  volver(q.size ? `${camino}?${q}` : camino, "ok", ok);
}

export async function editarUnidadEscenario(form: FormData) {
  const nombre = texto(form, "nombre");
  if (nombre.length < 2) volver(texto(form, "ruta"), "error", "El nombre es obligatorio.");
  await cambio(form, "escenario_editar", { p_unidad: texto(form, "unidad_id"), p_nombre: nombre, p_codigo: texto(form, "codigo"), p_tipo: texto(form, "tipo"), p_nota: texto(form, "nota") },
    "escenario_editar_unidad", "Unidad actualizada.");
}

export async function moverUnidadEscenario(form: FormData) {
  await cambio(form, "escenario_mover", { p_unidad: texto(form, "unidad_id"), p_padre: uuid(texto(form, "padre_id")), p_nota: texto(form, "nota") },
    "escenario_mover_unidad", "Unidad movida con todo lo que depende de ella.");
}

export async function crearUnidadEscenario(form: FormData) {
  const nombre = texto(form, "nombre");
  if (nombre.length < 2) volver(texto(form, "ruta"), "error", "El nombre es obligatorio.");
  await cambio(form, "escenario_crear_unidad", { p_escenario: texto(form, "escenario_id"), p_padre: uuid(texto(form, "padre_id")), p_nombre: nombre, p_codigo: texto(form, "codigo"), p_tipo: texto(form, "tipo"), p_nota: texto(form, "nota") },
    "escenario_crear_unidad", `«${nombre}» creada.`, null);
}

export async function fusionarUnidadEscenario(form: FormData) {
  const destino = uuid(texto(form, "destino_id"));
  if (!destino) volver(texto(form, "ruta"), "error", "Elige la unidad que absorbe.");
  await cambio(form, "escenario_fusionar", { p_origen: texto(form, "unidad_id"), p_destino: destino, p_nota: texto(form, "nota") },
    "escenario_fusionar_unidad", "Unidades fusionadas: los dependientes pasaron a la que absorbe.", destino);
}

export async function eliminarUnidadEscenario(form: FormData) {
  await cambio(form, "escenario_eliminar", { p_unidad: texto(form, "unidad_id"), p_nota: texto(form, "nota") },
    "escenario_eliminar_unidad", "Unidad eliminada del escenario: lo que dependía de ella subió a su superior.", uuid(texto(form, "padre_actual")));
}

/** El PM convierte una hipótesis de sesión en escenario propuesto (toma el siguiente PROP-x). */
export async function promoverEscenario(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "escenario_id");
  const s = await supa();
  const { data, error } = await s.schema("org").rpc("escenario_promover", { p_esc: id });
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "promover_escenario", "escenario", id, { codigo: data });
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", `La hipótesis es ahora el escenario ${data}: entra al tablero y al comparador.`);
}
