"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { rolEnProyecto } from "@/lib/datos";
import { armarEntregable } from "@/lib/informe";
import { VISTA, type EntregableR } from "@/lib/informe-campos";
import { CONTROLES, contextoGuardia, revisarGuardia } from "@/lib/guardia";
import { mascaraDe } from "@/lib/nombres";

/** Constructor del informe. La RLS decide quién escribe; validar, publicar y congelar quedan para socio o PM. */
const ent = async () => (await supa()).schema("entregables");
const esPm = async (pid: string) => ["socio_admin", "pm"].includes((await rolEnProyecto(pid)) ?? "");
const fin = (ruta: string, msg: string) => { revalidatePath(ruta.split("?")[0].split("#")[0]); volver(ruta, "ok", msg); };

export async function crearEntregable(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), titulo = texto(form, "titulo");
  if (titulo.length < 3) volver(ruta, "error", "Escribe el título del entregable.");
  const s = await supa();
  const e = s.schema("entregables");
  const { data, error } = await e.from("entregable").insert({ proyecto_id: pid, titulo: titulo.slice(0, 200), hito_id: texto(form, "hito_id") || null }).select("id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  // Las secciones salen del catálogo del proyecto (Catálogos → Secciones del informe); se pueden cambiar después.
  const { data: cat } = await s.schema("core").from("catalogo_proyecto").select("nombre, descripcion, meta").eq("proyecto_id", pid).eq("tipo", "seccion_informe").eq("activo", true).order("orden").order("nombre");
  if (cat?.length) {
    const { error: e2 } = await e.from("seccion").insert(cat.map((c, i) => ({
      proyecto_id: pid, entregable_id: data.id, codigo: String(i + 1), orden: i + 1, titulo: c.nombre, proposito: c.descripcion,
      dimensiones: Array.isArray((c.meta as { dimensiones?: unknown })?.dimensiones) ? ((c.meta as { dimensiones: string[] }).dimensiones) : [],
    })));
    if (e2) volver(ruta, "error", mensajeError(e2));
  }
  await auditar(pid, "informe_crear", "entregable", data.id, { codigo: data.codigo, secciones: cat?.length ?? 0 });
  revalidatePath(ruta);
  volver(`${ruta}/${data.id}`, "ok", `${data.codigo} creado con ${cat?.length ?? 0} sección(es) del catálogo.`);
}

export async function estadoEntregable(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id"), pid = texto(form, "proyecto_id"), estado = texto(form, "estado");
  if (["validado", "publicado"].includes(estado) && !(await esPm(pid))) volver(ruta, "error", "Validar o publicar lo hace un socio o el PM.");
  const { error } = await (await ent()).from("entregable").update({ estado, titulo: texto(form, "titulo").slice(0, 200) || undefined, responsable_id: texto(form, "responsable_id") || null }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, "informe_estado", "entregable", id, { estado });
  fin(ruta, "Entregable actualizado.");
}

export async function eliminarEntregable(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id"), pid = texto(form, "proyecto_id");
  if (texto(form, "confirmar") !== "ELIMINAR") volver(ruta, "error", "Escribe ELIMINAR para confirmar.");
  const { data, error } = await (await ent()).from("entregable").delete().eq("id", id).select("codigo");
  if (error || !data?.length) volver(ruta, "error", error ? mensajeError(error) : "Tu rol no permite eliminarlo.");
  await auditar(pid, "informe_eliminar", "entregable", id, { codigo: data[0].codigo });
  revalidatePath(ruta);
  volver(ruta.replace(/\/informe\/.*/, "/informe"), "ok", `${data[0].codigo} eliminado.`);
}

/** Renumera los códigos de sección según el orden (1, 2, 3…), en dos pasos para no chocar con el único. */
async function renumerar(entregableId: string) {
  const e = await ent();
  const { data } = await e.from("seccion").select("id").eq("entregable_id", entregableId).order("orden").order("codigo");
  const xs = data ?? [];
  for (const [i, x] of xs.entries()) await e.from("seccion").update({ codigo: String(1000 + i), orden: i + 1 }).eq("id", x.id);
  for (const [i, x] of xs.entries()) await e.from("seccion").update({ codigo: String(i + 1) }).eq("id", x.id);
}

export async function agregarSeccion(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), eid = texto(form, "entregable_id"), titulo = texto(form, "titulo");
  if (titulo.length < 2) volver(ruta, "error", "Escribe el título de la sección.");
  const e = await ent();
  const { data: xs } = await e.from("seccion").select("orden").eq("entregable_id", eid);
  const n = (xs ?? []).length + 1;
  const { data, error } = await e.from("seccion").insert({ proyecto_id: pid, entregable_id: eid, codigo: String(1000 + n), orden: Math.max(0, ...(xs ?? []).map((x) => x.orden)) + 1, titulo: titulo.slice(0, 200) }).select("id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await renumerar(eid);
  await auditar(pid, "informe_seccion", "seccion", data.id, { accion: "agregar", titulo });
  fin(ruta, "Sección agregada.");
}

export async function guardarSeccion(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), id = texto(form, "id"), estado = texto(form, "estado");
  if (estado === "validado" && !(await esPm(pid))) volver(ruta, "error", "Validar una sección lo hace un socio o el PM.");
  const { error } = await (await ent()).from("seccion").update({
    titulo: texto(form, "titulo").slice(0, 200), proposito: texto(form, "proposito").slice(0, 2000) || null, estado,
    responsable_id: texto(form, "responsable_id") || null, dimensiones: form.getAll("dimensiones").map(String).filter(Boolean),
  }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, "informe_seccion", "seccion", id, { accion: "editar", estado });
  fin(ruta, "Sección guardada.");
}

export async function moverSeccion(form: FormData) {
  const ruta = texto(form, "ruta"), eid = texto(form, "entregable_id"), id = texto(form, "id"), dir = texto(form, "dir") === "arriba" ? -1 : 1;
  const e = await ent();
  const { data } = await e.from("seccion").select("id, orden").eq("entregable_id", eid).order("orden").order("codigo");
  const xs = data ?? [];
  const i = xs.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= xs.length) volver(ruta, "error", "No se puede mover más.");
  [xs[i], xs[j]] = [xs[j], xs[i]];
  for (const [k, x] of xs.entries()) await e.from("seccion").update({ orden: k + 1 }).eq("id", x.id);
  await renumerar(eid);
  fin(ruta, "Orden actualizado.");
}

export async function eliminarSeccion(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), eid = texto(form, "entregable_id"), id = texto(form, "id");
  const { data, error } = await (await ent()).from("seccion").delete().eq("id", id).select("titulo");
  if (error || !data?.length) volver(ruta, "error", error ? mensajeError(error) : "Quitar una sección lo hace un socio o el PM.");
  await renumerar(eid);
  await auditar(pid, "informe_seccion", "seccion", id, { accion: "eliminar", titulo: data[0].titulo });
  fin(ruta, "Sección eliminada.");
}

export async function agregarBloque(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), sid = texto(form, "seccion_id"), tipo = texto(form, "tipo");
  let contenido: Record<string, unknown> = {};
  let hallazgo_ids: string[] = [];
  if (tipo === "texto" || tipo === "nota_interna") {
    const md = texto(form, "md");
    if (!md) volver(ruta, "error", "Escribe el texto.");
    contenido = { md: md.slice(0, 20000) };
    hallazgo_ids = form.getAll("hallazgo_ids").map(String).filter(Boolean);
  } else if (tipo === "hallazgo") {
    const h = texto(form, "hallazgo_id");
    if (!h) volver(ruta, "error", "Elige el hallazgo.");
    contenido = { hallazgo_id: h }; hallazgo_ids = [h];
  } else if (tipo === "dato") {
    const [vista, param] = texto(form, "vista").split("|");
    const v = VISTA.get(vista);
    if (!v) volver(ruta, "error", "Elige el dato.");
    const parametros: Record<string, string> = {};
    if (v.parametro === "alerta") parametros.alerta = param || texto(form, "alerta");
    else if (v.parametro !== "ninguno") parametros.fuente = param || "";
    if (v.parametro !== "ninguno" && !Object.values(parametros)[0]) volver(ruta, "error", "Ese dato necesita elegir la fuente.");
    contenido = { vista, parametros };
  } else volver(ruta, "error", "Tipo de bloque desconocido.");
  const e = await ent();
  const { data: xs } = await e.from("bloque").select("orden").eq("seccion_id", sid).order("orden", { ascending: false }).limit(1);
  const { data, error } = await e.from("bloque").insert({ proyecto_id: pid, seccion_id: sid, tipo, contenido, hallazgo_ids, orden: (xs?.[0]?.orden ?? 0) + 1 }).select("id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, "informe_bloque", "bloque", data.id, { accion: "agregar", tipo });
  fin(`${ruta}#b-${data.id}`, "Bloque agregado.");
}

export async function guardarBloque(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), id = texto(form, "id");
  const md = texto(form, "md");
  if (!md) volver(ruta, "error", "El texto no puede quedar vacío: elimina el bloque si sobra.");
  const { error } = await (await ent()).from("bloque").update({ contenido: { md: md.slice(0, 20000) }, hallazgo_ids: form.getAll("hallazgo_ids").map(String).filter(Boolean) }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, "informe_bloque", "bloque", id, { accion: "editar" });
  fin(`${ruta}#b-${id}`, "Texto guardado.");
}

export async function moverBloque(form: FormData) {
  const ruta = texto(form, "ruta"), sid = texto(form, "seccion_id"), id = texto(form, "id"), dir = texto(form, "dir") === "arriba" ? -1 : 1;
  const e = await ent();
  const { data } = await e.from("bloque").select("id").eq("seccion_id", sid).order("orden").order("creado_en");
  const xs = data ?? [];
  const i = xs.findIndex((x) => x.id === id), j = i + dir;
  if (i < 0 || j < 0 || j >= xs.length) volver(ruta, "error", "No se puede mover más.");
  [xs[i], xs[j]] = [xs[j], xs[i]];
  for (const [k, x] of xs.entries()) await e.from("bloque").update({ orden: k + 1 }).eq("id", x.id);
  fin(`${ruta}#b-${id}`, "Orden actualizado.");
}

export async function eliminarBloque(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), id = texto(form, "id");
  const { error } = await (await ent()).from("bloque").delete().eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, "informe_bloque", "bloque", id, { accion: "eliminar" });
  fin(ruta, "Bloque eliminado.");
}

/** Congela una versión: resuelve los datos vivos, deja fuera las notas internas y guarda el resultado con su huella. */
export async function congelarVersion(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), id = texto(form, "id"), motivo = texto(form, "motivo");
  if (!(await esPm(pid))) volver(ruta, "error", "Congelar una versión lo hace un socio o el PM.");
  if (motivo.length < 3) volver(ruta, "error", "Escribe el motivo de la versión (p. ej., «Para revisión del comité»).");
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("id, codigo, config, cliente:cliente_id(nombre)").eq("id", pid).single();
  if (!p) volver(ruta, "error", "Proyecto no encontrado.");
  const doc = await armarEntregable(s, { id: p.id, codigo: p.codigo, config: p.config ?? {}, cliente: p.cliente as unknown as { nombre: string } | null }, id, await mascaraDe(p), false);
  if (!doc) volver(ruta, "error", "Entregable no encontrado.");
  const { data, error } = await s.schema("entregables").from("version").insert({ proyecto_id: pid, entregable_id: id, motivo: motivo.slice(0, 300), contenido: doc }).select("numero, etiqueta").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, "informe_congelar", "entregable", id, { version: data.numero, motivo });
  fin(ruta, `Versión ${data.etiqueta} congelada.`);
}

/** Publica una versión congelada en el portal para que el comité del cliente la revise. */
export async function publicarVersion(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), vid = texto(form, "version_id");
  if (!(await esPm(pid))) volver(ruta, "error", "Publicar en el portal lo hace un socio o el PM.");
  const s = await supa();
  const e = s.schema("entregables");
  const { data: v } = await e.from("version").select("id, entregable_id, etiqueta, contenido").eq("id", vid).eq("proyecto_id", pid).single();
  if (!v) volver(ruta, "error", "Versión no encontrada.");
  const conCitas = form.get("con_citas") === "on";
  // Guardia de publicación: revisa lo que el cliente vería. Lo que bloquea no sale; los nombres del directorio los confirma quien publica.
  const g = revisarGuardia(v.contenido as EntregableR, conCitas, await contextoGuardia(s, pid));
  if (g.bloquea) {
    const tipos = [...new Set(g.fallas.filter((f) => f.nivel === "bloquea").map((f) => CONTROLES[f.control] ?? f.control))];
    volver(ruta, "error", `La guardia no deja publicar: ${g.bloquea} problema(s) de ${tipos.join(", ").toLowerCase()}. Corrige en el editor y congela otra versión.`);
  }
  if (g.confirmar && form.get("confirmo_nombres") !== "on") volver(ruta, "error", "La versión nombra a personas del directorio del proyecto: confirma que pueden salir o corrige el texto.");
  // Una sola versión vigente por entregable en el portal: las anteriores se retiran (lo observado se conserva).
  const { data: otras } = await e.from("version").select("id").eq("entregable_id", v.entregable_id).neq("id", vid);
  if (otras?.length) await e.from("publicacion").update({ retirada_en: new Date().toISOString() }).in("version_id", otras.map((x) => x.id)).is("retirada_en", null);
  const { data: ya } = await e.from("publicacion").select("id").eq("version_id", vid).maybeSingle();
  const cambios = { con_citas: conCitas, recibe_observaciones: true, retirada_en: null, guardia: g, permite_docx: false };
  const { error } = ya ? await e.from("publicacion").update(cambios).eq("id", ya.id) : await e.from("publicacion").insert({ proyecto_id: pid, version_id: vid, ...cambios });
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, "informe_publicar", "version", vid, { etiqueta: v.etiqueta, con_citas: conCitas, retiradas: otras?.length ?? 0, guardia: { confirmar: g.confirmar, avisos: g.avisos } });
  fin(ruta, `${v.etiqueta} publicada en el portal del cliente.`);
}

export async function cambiarPublicacion(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), id = texto(form, "id"), accion = texto(form, "accion");
  if (!(await esPm(pid))) volver(ruta, "error", "Lo hace un socio o el PM.");
  const cambios = accion === "retirar" ? { retirada_en: new Date().toISOString() } : accion === "cerrar" ? { recibe_observaciones: false } : { recibe_observaciones: true };
  const { error } = await (await ent()).from("publicacion").update(cambios).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, `informe_publicacion_${accion}`, "publicacion", id, {});
  fin(ruta, accion === "retirar" ? "Retirada del portal." : accion === "cerrar" ? "Ya no recibe observaciones." : "Vuelve a recibir observaciones.");
}

export async function responderObservacion(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), id = texto(form, "id"), estado = texto(form, "estado");
  const respuesta = texto(form, "respuesta");
  if (estado !== "abierta" && respuesta.length < 2) volver(ruta, "error", "Escribe la respuesta para el cliente.");
  const { error } = await (await ent()).from("observacion").update({ estado, respuesta: respuesta.slice(0, 3000) || null }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, "informe_responder_observacion", "observacion", id, { estado });
  fin(ruta, estado === "abierta" ? "Observación reabierta." : "Respuesta guardada: el cliente la ve en el portal.");
}

/** D9: la enlace y el comité descargan el Word solo si el PM lo activa y el comité ya validó todas las secciones. */
export async function permitirWord(form: FormData) {
  const ruta = texto(form, "ruta"), pid = texto(form, "proyecto_id"), id = texto(form, "id"), activar = texto(form, "activar") === "si";
  if (!(await esPm(pid))) volver(ruta, "error", "Lo hace un socio o el PM.");
  const s = await supa();
  if (activar) {
    const { data: ok } = await s.schema("entregables").rpc("publicacion_validada", { p_publicacion: id });
    if (!ok) volver(ruta, "error", "El Word se habilita cuando el comité validó todas las secciones y no quedan observaciones por responder.");
  }
  const { error } = await s.schema("entregables").from("publicacion").update({ permite_docx: activar }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(pid, activar ? "informe_word_activar" : "informe_word_desactivar", "publicacion", id, {});
  fin(ruta, activar ? "La enlace y el comité ya pueden descargar el Word." : "Descarga en Word desactivada.");
}
