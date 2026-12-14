"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { evaluarReglas } from "@/lib/reglas";
import { cruzarGobierno, leerComites, leerNiveles, resolutorGobierno } from "@/lib/gobierno";

async function reevaluar(proyectoId: string) {
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  return evaluarReglas(s, proyectoId, (p?.config ?? {}) as Record<string, unknown>);
}

/**
 * Carga comités por líneas. Un comité que ya existe se actualiza (lo que la línea trae) y su composición
 * para esa fuente se reemplaza; la composición según otras fuentes se conserva para compararlas.
 */
export async function cargarComites(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const fuente = texto(form, "fuente").slice(0, 200) || "principal";
  const documento = texto(form, "documento_id") || null;
  const { lineas, errores } = leerComites(texto(form, "filas"));
  if (errores.length) volver(ruta, "error", `No se cargó nada: ${errores.slice(0, 5).join("; ")}.`);
  if (!lineas.length) volver(ruta, "error", "Pega al menos una línea.");
  const s = await supa();
  const org = s.schema("org");
  // Primero los comités (para que un comité pueda ser miembro o aprobador de otro), luego su composición.
  for (const l of lineas) {
    const datos: Record<string, unknown> = { proyecto_id: proyectoId, nombre: l.nombre, estado: l.estado };
    if (l.clasificacion) datos.clasificacion = l.clasificacion;
    if (l.anio) datos.anio = l.anio;
    if (l.frecuencia) datos.frecuencia = l.frecuencia;
    if (l.documentacion) datos.documentacion = l.documentacion;
    if (documento) datos.documento_id = documento;
    const { error } = await org.from("comite").upsert(datos, { onConflict: "proyecto_id,nombre_norm" });
    if (error) volver(ruta, "error", `${l.nombre}: ${mensajeError(error)}`);
  }
  const g = await resolutorGobierno(s, proyectoId);
  const { data: cms } = await org.from("comite").select("id, nombre_norm").eq("proyecto_id", proyectoId);
  const idDe = new Map((cms ?? []).map((c) => [c.nombre_norm, c.id as string]));
  const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  let miembros = 0;
  for (const l of lineas) {
    const id = idDe.get(norm(l.nombre));
    const filas = ([["preside", l.preside], ["secretaria", l.secretaria], ["miembro", l.miembros]] as const)
      .flatMap(([rol, xs]) => xs.map((t, i) => ({ rol, texto: t, i })))
      .map(({ rol, texto: t, i }) => { const x = g.resolver(t); return { proyecto_id: proyectoId, comite_id: id, fuente, rol, texto: t.slice(0, 300), unidad_id: x.unidad_id, cargo_id: x.cargo_id, orden: i }; });
    if (!id || !filas.length) continue;
    await org.from("comite_miembro").delete().eq("comite_id", id).eq("fuente", fuente);
    const { error } = await org.from("comite_miembro").insert(filas);
    if (error) volver(ruta, "error", `${l.nombre}: ${mensajeError(error)}`);
    miembros += filas.length;
  }
  const cruce = await cruzarGobierno(s, proyectoId);
  await auditar(proyectoId, "comites_cargar", "proyecto", proyectoId, { comites: lineas.length, miembros, fuente, cruce });
  await reevaluar(proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", `${lineas.length} comité(s) y ${miembros} integrante(s) cargados según «${fuente}». Reconocidos en la estructura: ${cruce.miembrosReconocidos} de ${cruce.miembros}.`);
}

/** Carga niveles de aprobación por líneas. Reemplaza los de la misma fuente. */
export async function cargarNiveles(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const fuente = texto(form, "fuente").slice(0, 200);
  const documento = texto(form, "documento_id") || null;
  if (fuente.length < 2) volver(ruta, "error", "Indica la fuente (por ejemplo, el código de la circular).");
  const { lineas, errores } = leerNiveles(texto(form, "filas"));
  if (errores.length) volver(ruta, "error", `No se cargó nada: ${errores.slice(0, 5).join("; ")}.`);
  if (!lineas.length) volver(ruta, "error", "Pega al menos una línea.");
  const s = await supa();
  const org = s.schema("org");
  const g = await resolutorGobierno(s, proyectoId);
  const filas = lineas.map((l, i) => ({
    proyecto_id: proyectoId, fuente, documento_id: documento, operacion: l.operacion, aprobador_texto: l.aprobador, ...g.resolver(l.aprobador),
    monto_desde: l.desde, monto_hasta: l.hasta, moneda: l.moneda, condicion: l.condicion, orden: i,
  }));
  const { error: e1 } = await org.from("nivel_aprobacion").delete().eq("proyecto_id", proyectoId).eq("fuente", fuente);
  if (e1) volver(ruta, "error", mensajeError(e1));
  const { error } = await org.from("nivel_aprobacion").insert(filas);
  if (error) volver(ruta, "error", mensajeError(error));
  const cruce = await cruzarGobierno(s, proyectoId);
  await auditar(proyectoId, "aprobaciones_cargar", "proyecto", proyectoId, { niveles: filas.length, fuente, cruce });
  await reevaluar(proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", `${filas.length} nivel(es) de aprobación cargados de «${fuente}». Aprobadores reconocidos: ${cruce.aprobadoresReconocidos} de ${cruce.aprobadores}.`);
}

export async function cruzarGobiernoAhora(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const s = await supa();
  const r = await cruzarGobierno(s, proyectoId);
  await reevaluar(proyectoId);
  await auditar(proyectoId, "gobierno_cruzar", "proyecto", proyectoId, r);
  revalidatePath(ruta);
  volver(ruta, "ok", `Cruce hecho: ${r.miembrosReconocidos} de ${r.miembros} integrantes y ${r.aprobadoresReconocidos} de ${r.aprobadores} aprobadores reconocidos.${r.sinReconocer ? ` ${r.sinReconocer} nombre(s) en la bandeja de Unidades.` : ""}`);
}

export async function eliminarComite(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("org").from("comite").delete().eq("id", id).select("proyecto_id, nombre");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Solo la PM o el socio eliminan comités.");
  await auditar(data[0].proyecto_id, "comite_eliminar", "comite", id, { nombre: data[0].nombre });
  await reevaluar(data[0].proyecto_id);
  revalidatePath(ruta);
  volver(ruta, "ok", `Comité «${data[0].nombre}» eliminado con su composición.`);
}

export async function eliminarFuenteGobierno(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id"), fuente = texto(form, "fuente"), que = texto(form, "que");
  const s = await supa();
  const tabla = que === "niveles" ? "nivel_aprobacion" : "comite_miembro";
  const { data, error } = await s.schema("org").from(tabla).delete().eq("proyecto_id", proyectoId).eq("fuente", fuente).select("id");
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, que === "niveles" ? "aprobaciones_eliminar" : "composicion_eliminar", "proyecto", proyectoId, { fuente, filas: data?.length ?? 0 });
  await reevaluar(proyectoId);
  revalidatePath(ruta);
  volver(ruta, "ok", `Quitado lo cargado de «${fuente}» (${data?.length ?? 0} fila(s)).`);
}
