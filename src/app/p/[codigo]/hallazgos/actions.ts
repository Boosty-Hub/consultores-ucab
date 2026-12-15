"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { IMPACTOS, TIPOS_HALLAZGO } from "@/lib/datos";
import { aSegundos } from "@/lib/ingesta";

type Fuente = { tipo: "entrevista" | "documento"; entrevista_id?: string; segmento_id?: number; t_inicio_s?: number; documento_id?: string; pagina?: number; ubicacion?: string; cita_textual: string };

/** Lee la fuente de un formulario: entrevista + minuto (mm:ss) o documento + página/ubicación. */
function fuenteDe(form: FormData): Fuente | string {
  const tipo = texto(form, "fuente_tipo") === "documento" ? "documento" : "entrevista";
  const cita = texto(form, "cita");
  if (cita.length < 10) return "La cita textual debe tener al menos 10 caracteres.";
  if (tipo === "entrevista") {
    const entrevista_id = texto(form, "entrevista_id");
    const minuto = texto(form, "minuto");
    if (!entrevista_id) return "Elige la entrevista de la que sale la cita.";
    if (!/^\d{1,3}:\d{2}(:\d{2})?$/.test(minuto)) return "Indica el minuto de la cita como mm:ss (p. ej. 23:10).";
    const seg = Number(texto(form, "segmento_id"));
    return { tipo, entrevista_id, t_inicio_s: aSegundos(minuto), cita_textual: cita, ...(Number.isInteger(seg) && seg > 0 ? { segmento_id: seg } : {}) };
  }
  const documento_id = texto(form, "documento_id");
  const pagina = Number(texto(form, "pagina")) || undefined;
  const ubicacion = texto(form, "ubicacion") || undefined;
  if (!documento_id) return "Elige el documento de la cita.";
  if (!pagina && !ubicacion) return "Indica la página o la ubicación (hoja, lámina…) de la cita.";
  return { tipo, documento_id, pagina, ubicacion, cita_textual: cita };
}

function resultadoCita(verificadas: number, total: number) {
  return verificadas === total ? "cita verificada contra la transcripción" : "ojo: la cita no aparece tal cual en la transcripción; revísala";
}

export async function crearHallazgo(form: FormData) {
  const ruta = texto(form, "ruta");
  const codigoProyecto = texto(form, "codigo_proyecto");
  const proyectoId = texto(form, "proyecto_id");
  const titulo = texto(form, "titulo");
  const tipo = texto(form, "tipo");
  if (titulo.length < 5) volver(ruta, "error", "El título debe tener al menos 5 caracteres.");
  if (!(tipo in TIPOS_HALLAZGO)) volver(ruta, "error", "Elige el tipo de hallazgo.");
  const f = fuenteDe(form);
  if (typeof f === "string") volver(ruta, "error", f);
  const impacto = texto(form, "impacto");
  const s = await supa();
  const { data, error } = await s.schema("evidencia").rpc("crear_hallazgo", {
    p_proyecto: proyectoId, p_titulo: titulo, p_enunciado: texto(form, "enunciado"), p_dimension: texto(form, "dimension"), p_tipo: tipo,
    p_area: texto(form, "area_id") || null, p_impacto: impacto in IMPACTOS ? impacto : "", p_sensible: form.get("sensible") === "on",
    p_origen: "consultor", p_minuta: null, p_minuta_indice: null, p_fuentes: [f], p_preguntas: form.getAll("preguntas").map(String),
  });
  if (error) volver(ruta, "error", mensajeError(error));
  const h = (data as { id: string; codigo: string; citas_verificadas: number; citas: number }[])[0];
  await auditar(proyectoId, "crear_hallazgo", "hallazgo", h.id, { codigo: h.codigo });
  const alertaId = texto(form, "alerta_id");
  if (alertaId) {
    const { data: u } = await s.auth.getUser();
    await s.schema("evidencia").from("alerta").update({ estado: "convertida", hallazgo_id: h.id, revisada_por: u.user?.id, revisada_en: new Date().toISOString() }).eq("id", alertaId);
    await auditar(proyectoId, "alerta_convertir", "alerta", alertaId, { hallazgo: h.codigo });
  }
  revalidatePath(`/p/${codigoProyecto}/hallazgos`);
  const nota = f.tipo === "entrevista" ? ` (${resultadoCita(h.citas_verificadas, h.citas)})` : "";
  redirect(`/p/${codigoProyecto}/hallazgos/${h.id}?ok=${encodeURIComponent(`Hallazgo ${h.codigo} creado${nota}.`)}`);
}

/** Lleva un hallazgo propuesto por la minuta al banco, con su cita anclada al segmento. */
export async function promoverDesdeMinuta(form: FormData) {
  const ruta = texto(form, "ruta");
  const minutaId = texto(form, "minuta_id");
  const indice = Number(texto(form, "indice"));
  const s = await supa();
  const { data: m } = await s.schema("evidencia").from("minuta").select("id, proyecto_id, entrevista_id, contenido").eq("id", minutaId).single();
  type HM = { dimension: string; tipo: string; afirmacion: string; sensible: boolean; cita: string; segmento: number };
  const hm = ((m?.contenido as { hallazgos?: HM[] } | undefined)?.hallazgos ?? [])[indice];
  if (!m || !hm) volver(ruta, "error", "No se encontró ese hallazgo en la minuta.");
  const { data: ing } = await s.schema("evidencia").from("ingesta").select("id").eq("entrevista_id", m.entrevista_id).eq("estado", "mapeada").order("creado_en", { ascending: false }).limit(1).maybeSingle();
  const { data: seg } = ing
    ? await s.schema("evidencia").from("segmento").select("id, inicio_s").eq("ingesta_id", ing.id).eq("idx", hm.segmento).maybeSingle()
    : { data: null };
  const titulo = hm.afirmacion.length > 140 ? hm.afirmacion.slice(0, 137).replace(/\s+\S*$/, "") + "…" : hm.afirmacion;
  const { data, error } = await s.schema("evidencia").rpc("crear_hallazgo", {
    p_proyecto: m.proyecto_id, p_titulo: titulo, p_enunciado: hm.afirmacion, p_dimension: hm.dimension, p_tipo: hm.tipo,
    p_area: null, p_impacto: "", p_sensible: hm.sensible, p_origen: "ia", p_minuta: m.id, p_minuta_indice: indice,
    p_fuentes: [{ tipo: "entrevista", entrevista_id: m.entrevista_id, segmento_id: seg?.id ?? null, t_inicio_s: seg?.inicio_s ?? 0, cita_textual: hm.cita }],
    p_preguntas: [],
  });
  if (error) volver(ruta, "error", error.code === "23505" ? "Ese hallazgo ya está en el banco." : mensajeError(error));
  const h = (data as { id: string; codigo: string; citas_verificadas: number; citas: number }[])[0];
  await auditar(m.proyecto_id, "promover_hallazgo", "hallazgo", h.id, { codigo: h.codigo, minuta: m.id, indice });
  revalidatePath(ruta);
  volver(ruta, "ok", `Llevado al banco como ${h.codigo} (${resultadoCita(h.citas_verificadas, h.citas)}).`);
}

export async function editarHallazgo(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const tipo = texto(form, "tipo");
  const impacto = texto(form, "impacto");
  const s = await supa();
  const { data, error } = await s.schema("evidencia").from("hallazgo").update({
    titulo: texto(form, "titulo"), enunciado: texto(form, "enunciado"), dimension: texto(form, "dimension"),
    tipo: tipo in TIPOS_HALLAZGO ? tipo : undefined, area_id: texto(form, "area_id") || null,
    impacto: impacto in IMPACTOS ? impacto : null, sensible: form.get("sensible") === "on",
  }).eq("id", id).select("proyecto_id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  const preguntas = form.getAll("preguntas").map(String);
  await s.schema("evidencia").from("hallazgo_pregunta").delete().eq("hallazgo_id", id);
  if (preguntas.length) {
    await s.schema("evidencia").from("hallazgo_pregunta").insert(preguntas.map((pg) => ({ hallazgo_id: id, pregunta_guia_id: pg, proyecto_id: data.proyecto_id })));
  }
  await auditar(data.proyecto_id, "editar_hallazgo", "hallazgo", id);
  revalidatePath(ruta);
  volver(ruta, "ok", "Hallazgo guardado.");
}

export async function cambiarEstadoHallazgo(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const estado = texto(form, "estado");
  const s = await supa();
  const cambios: Record<string, unknown> = { estado };
  if (estado === "descartado") {
    const motivo = texto(form, "motivo");
    if (motivo.length < 5) volver(ruta, "error", "Escribe el motivo del descarte.");
    cambios.motivo_descarte = motivo;
  }
  if (estado === "fusionado") {
    const destino = texto(form, "destino").toUpperCase();
    const { data: d } = await s.schema("evidencia").from("hallazgo").select("id, estado").eq("codigo", destino).maybeSingle();
    if (!d || d.id === id) volver(ruta, "error", "Indica el código de otro hallazgo del banco (p. ej. CCC-H-004).");
    if (d.estado === "fusionado" || d.estado === "descartado") volver(ruta, "error", "No se puede fusionar en un hallazgo descartado o fusionado.");
    cambios.fusionado_en_id = d.id;
    // Las citas pasan al hallazgo destino: la evidencia no se pierde.
    const { data: fs } = await s.schema("evidencia").from("hallazgo_fuente").select("proyecto_id, tipo, entrevista_id, segmento_id, t_inicio_s, documento_id, pagina, ubicacion, cita_textual").eq("hallazgo_id", id);
    if (fs?.length) await s.schema("evidencia").from("hallazgo_fuente").insert(fs.map((f) => ({ ...f, hallazgo_id: d.id })));
  } else {
    cambios.fusionado_en_id = null;
  }
  if (estado === "propuesto") cambios.motivo_descarte = null;
  const { data, error } = await s.schema("evidencia").from("hallazgo").update(cambios).eq("id", id).select("proyecto_id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, `hallazgo_${estado}`, "hallazgo", id, { codigo: data.codigo });
  revalidatePath(ruta);
  volver(ruta, "ok", estado === "validado" ? "Hallazgo validado." : estado === "fusionado" ? "Fusionado: sus citas pasaron al hallazgo destino." : "Estado actualizado.");
}

export async function agregarFuente(form: FormData) {
  const ruta = texto(form, "ruta");
  const hallazgoId = texto(form, "hallazgo_id");
  const proyectoId = texto(form, "proyecto_id");
  const f = fuenteDe(form);
  if (typeof f === "string") volver(ruta, "error", f);
  const s = await supa();
  const { data, error } = await s.schema("evidencia").from("hallazgo_fuente").insert({ ...f, proyecto_id: proyectoId, hallazgo_id: hallazgoId }).select("id, cita_verificada").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "agregar_fuente", "hallazgo", hallazgoId, { fuente: data.id });
  revalidatePath(ruta);
  volver(ruta, "ok", f.tipo === "entrevista" ? `Cita agregada (${data.cita_verificada ? "verificada" : "no aparece tal cual en la transcripción: revísala"}).` : "Fuente documental agregada.");
}

export async function eliminarFuente(form: FormData) {
  const ruta = texto(form, "ruta");
  const s = await supa();
  const { error } = await s.schema("evidencia").from("hallazgo_fuente").delete().eq("id", texto(form, "id"));
  if (error) volver(ruta, "error", /al menos una cita/.test(error.message) ? "Es la única cita del hallazgo: agrega otra antes de quitar esta." : mensajeError(error));
  revalidatePath(ruta);
  volver(ruta, "ok", "Cita eliminada.");
}
