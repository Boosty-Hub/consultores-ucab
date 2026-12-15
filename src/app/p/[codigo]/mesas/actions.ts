"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { CLASES_DECISION, ESTADOS_DECISION, ESTADOS_MESA, TIPOS_VISTA, guionDe, type Opcion, type TipoVista, type Vista } from "@/lib/mesas";

const uuid = (v: string) => (/^[0-9a-f-]{36}$/.test(v) ? v : null);
const opt = (v: string) => v || null;

// ───────────── mesas ─────────────

function datosMesa(form: FormData) {
  const fecha = texto(form, "fecha");
  return {
    titulo: texto(form, "titulo"),
    objetivo: opt(texto(form, "objetivo")),
    lugar: opt(texto(form, "lugar")),
    // la fecha llega en hora de Caracas (datetime-local); se guarda con su desfase
    fecha: fecha ? `${fecha}:00-04:00` : null,
    hito_id: uuid(texto(form, "hito_id")),
  };
}

export async function crearMesa(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyecto = texto(form, "proyecto_id");
  const d = datosMesa(form);
  if (d.titulo.length < 3) volver(ruta, "error", "Ponle un título a la mesa.");
  const s = await supa();
  const { data, error } = await s.schema("entregables").from("mesa").insert({ proyecto_id: proyecto, ...d }).select("id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyecto, "crear_mesa", "mesa", data.id, { codigo: data.codigo, titulo: d.titulo });
  redirect(`${ruta}/${data.id}?ok=${encodeURIComponent(`Mesa ${data.codigo} creada. Arma su guion de vistas y sus preguntas de decisión.`)}`);
}

export async function editarMesa(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "mesa_id");
  const d = datosMesa(form);
  if (d.titulo.length < 3) volver(ruta, "error", "El título es obligatorio.");
  const s = await supa();
  const { error } = await s.schema("entregables").from("mesa").update(d).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "editar_mesa", "mesa", id, { titulo: d.titulo });
  revalidatePath(ruta);
  volver(ruta, "ok", "Mesa actualizada.");
}

export async function estadoMesa(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "mesa_id");
  const estado = texto(form, "estado");
  if (!(estado in ESTADOS_MESA)) volver(ruta, "error", "Estado no válido.");
  const cambios: Record<string, unknown> = { estado, cerrada_en: estado === "cerrada" ? new Date().toISOString() : null };
  if (form.has("minuta")) cambios.minuta = opt(texto(form, "minuta"));
  const s = await supa();
  const { error } = await s.schema("entregables").from("mesa").update(cambios).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "estado_mesa", "mesa", id, { estado });
  revalidatePath(ruta);
  volver(ruta, "ok", estado === "cerrada" ? "Mesa cerrada con su minuta." : `Mesa ${ESTADOS_MESA[estado].label.toLowerCase()}.`);
}

export async function eliminarMesa(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "mesa_id");
  const s = await supa();
  const { data, error } = await s.schema("entregables").from("mesa").delete().eq("id", id).select("codigo");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Tu rol no permite borrar mesas.");
  await auditar(texto(form, "proyecto_id"), "eliminar_mesa", "mesa", id, { codigo: data[0].codigo });
  redirect(`${texto(form, "lista")}?ok=${encodeURIComponent(`Mesa ${data[0].codigo} borrada; sus decisiones se conservan en el registro.`)}`);
}

// ───────────── guion de vistas ─────────────

async function guardarGuion(form: FormData, cambiar: (g: Vista[]) => Vista[], ok: string) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "mesa_id");
  const s = await supa();
  const { data, error: e1 } = await s.schema("entregables").from("mesa").select("guion").eq("id", id).single();
  if (e1) volver(ruta, "error", mensajeError(e1));
  const guion = cambiar(guionDe(data.guion));
  const { error } = await s.schema("entregables").from("mesa").update({ guion }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "editar_guion_mesa", "mesa", id, { vistas: guion.length });
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", ok);
}

function vistaDe(form: FormData): Vista | string {
  const tipo = texto(form, "tipo") as TipoVista;
  if (!(tipo in TIPOS_VISTA)) return "Elige qué muestra la vista.";
  const minutos = Number(texto(form, "minutos"));
  const v: Vista = { id: crypto.randomUUID(), tipo, titulo: texto(form, "titulo") || undefined, nota: texto(form, "nota") || undefined, minutos: Number.isFinite(minutos) && minutos > 0 ? Math.min(minutos, 240) : undefined };
  if (tipo === "texto") { v.cuerpo = texto(form, "cuerpo"); if (!v.titulo && !v.cuerpo) return "Un texto necesita título o contenido."; }
  if (tipo === "escenario" || tipo === "comparar") { v.escenario_id = uuid(texto(form, "escenario_id")) ?? undefined; if (!v.escenario_id) return "Elige el escenario."; }
  if (tipo === "comparar") v.con = uuid(texto(form, "con")) ?? "actual";
  if (tipo === "decision") { v.decision_id = uuid(texto(form, "decision_id")) ?? undefined; if (!v.decision_id) return "Elige la pregunta de decisión."; v.mostrar_recomendacion = form.get("mostrar_recomendacion") === "on"; }
  return v;
}

export async function agregarVista(form: FormData) {
  const v = vistaDe(form);
  if (typeof v === "string") volver(texto(form, "ruta"), "error", v);
  await guardarGuion(form, (g) => [...g, v], "Vista agregada al guion.");
}

export async function moverVista(form: FormData) {
  const id = texto(form, "vista_id"), dir = texto(form, "dir");
  await guardarGuion(form, (g) => {
    const i = g.findIndex((x) => x.id === id), j = dir === "arriba" ? i - 1 : i + 1;
    if (i < 0 || j < 0 || j >= g.length) return g;
    const c = [...g]; [c[i], c[j]] = [c[j], c[i]];
    return c;
  }, "Guion reordenado.");
}

export async function quitarVista(form: FormData) {
  const id = texto(form, "vista_id");
  await guardarGuion(form, (g) => g.filter((x) => x.id !== id), "Vista quitada del guion.");
}

// ───────────── decisiones, acuerdos, acciones y pendientes ─────────────

function datosDecision(form: FormData) {
  const clase = texto(form, "clase") in CLASES_DECISION ? texto(form, "clase") : "decision";
  const opciones: Opcion[] = [];
  for (let i = 0; i < 4; i++) {
    const t = texto(form, `op${i}_texto`);
    if (t) opciones.push({ texto: t, pros: texto(form, `op${i}_pros`) || undefined, contras: texto(form, `op${i}_contras`) || undefined, escenario_id: uuid(texto(form, `op${i}_escenario`)) });
  }
  return {
    clase, tema: opt(texto(form, "tema")), pregunta: texto(form, "pregunta"), contexto: opt(texto(form, "contexto")),
    opciones: clase === "decision" ? opciones : [], recomendacion: opt(texto(form, "recomendacion")),
    responsable: opt(texto(form, "responsable")), vence: opt(texto(form, "vence")), sensible: form.get("sensible") === "on",
  };
}

async function enlazarHallazgos(s: Awaited<ReturnType<typeof supa>>, decision: string, proyecto: string, form: FormData) {
  if (!form.has("hallazgos_presentes")) return;
  const ids = form.getAll("hallazgos").map(String).filter((x) => uuid(x));
  await s.schema("entregables").from("decision_hallazgo").delete().eq("decision_id", decision);
  if (ids.length) await s.schema("entregables").from("decision_hallazgo").insert(ids.map((h) => ({ decision_id: decision, hallazgo_id: h, proyecto_id: proyecto })));
}

export async function crearDecision(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyecto = texto(form, "proyecto_id");
  const d = datosDecision(form);
  if (d.pregunta.length < 5) volver(ruta, "error", "Escribe la pregunta o el texto (al menos 5 caracteres).");
  if (d.clase === "decision" && d.opciones.length < 2) volver(ruta, "error", "Una decisión necesita al menos dos opciones; si no hay opciones, regístrala como acuerdo o pendiente.");
  const mesa = uuid(texto(form, "mesa_id"));
  const s = await supa();
  const { data, error } = await s.schema("entregables").from("decision").insert({ proyecto_id: proyecto, mesa_id: mesa, ...d, estado: d.clase === "acuerdo" ? "acordada" : "abierta", registrado_en_mesa: form.get("en_mesa") === "1" }).select("id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await enlazarHallazgos(s, data.id, proyecto, form);
  // una decisión de una mesa entra sola al guion como pregunta de decisión
  if (mesa && d.clase === "decision" && form.get("al_guion") === "on") {
    const { data: m } = await s.schema("entregables").from("mesa").select("guion").eq("id", mesa).single();
    const g = guionDe(m?.guion);
    await s.schema("entregables").from("mesa").update({ guion: [...g, { id: crypto.randomUUID(), tipo: "decision", decision_id: data.id, mostrar_recomendacion: true }] }).eq("id", mesa);
  }
  await auditar(proyecto, "crear_decision", "decision", data.id, { codigo: data.codigo, clase: d.clase, mesa });
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", `Registrado: ${CLASES_DECISION[d.clase].label.toLowerCase()} ${data.codigo}.`);
}

export async function editarDecision(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "decision_id");
  const d = datosDecision(form);
  if (d.pregunta.length < 5) volver(ruta, "error", "Escribe la pregunta o el texto (al menos 5 caracteres).");
  if (d.clase === "decision" && d.opciones.length < 2) volver(ruta, "error", "Una decisión necesita al menos dos opciones.");
  const s = await supa();
  const { error } = await s.schema("entregables").from("decision").update(d).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await enlazarHallazgos(s, id, texto(form, "proyecto_id"), form);
  await auditar(texto(form, "proyecto_id"), "editar_decision", "decision", id, { clase: d.clase });
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", "Registro actualizado.");
}

/** Lo que resolvió la mesa: opción elegida, lo decidido, el criterio que expresó el comité y el estado. */
export async function registrarResultado(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "decision_id");
  const estado = texto(form, "estado");
  if (!(estado in ESTADOS_DECISION)) volver(ruta, "error", "Estado no válido.");
  const op = texto(form, "opcion_elegida");
  const s = await supa();
  const { error } = await s.schema("entregables").from("decision").update({
    estado, opcion_elegida: op === "" ? null : Number(op), resultado: opt(texto(form, "resultado")), criterio_comite: opt(texto(form, "criterio_comite")),
    registrado_en_mesa: form.get("en_mesa") === "1" ? true : undefined,
  }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "resultado_decision", "decision", id, { estado });
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", `Resultado registrado: ${ESTADOS_DECISION[estado].label.toLowerCase()}.`);
}

/** R-ME-01: el PM aplica una decisión acordada; nace una versión nueva del escenario elegido, que la cita. */
export async function aplicarDecision(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "decision_id");
  const base = uuid(texto(form, "base_id"));
  if (!base) volver(ruta, "error", "Elige el escenario sobre el que se aplica.");
  const s = await supa();
  const { data, error } = await s.schema("entregables").rpc("aplicar_decision", { p_decision: id, p_base: base });
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "aplicar_decision", "decision", id, { escenario: data });
  redirect(`${texto(form, "escenarios")}/${data}?ok=${encodeURIComponent("Decisión aplicada: esta es la versión nueva del escenario. Haz aquí los cambios que acordó la mesa.")}`);
}

export async function eliminarDecision(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "decision_id");
  const s = await supa();
  const { data, error } = await s.schema("entregables").from("decision").delete().eq("id", id).select("codigo, mesa_id");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!data?.length) volver(ruta, "error", "Tu rol no permite borrar registros.");
  if (data[0].mesa_id) {
    const { data: m } = await s.schema("entregables").from("mesa").select("guion").eq("id", data[0].mesa_id).single();
    const g = guionDe(m?.guion);
    if (g.some((v) => v.decision_id === id)) await s.schema("entregables").from("mesa").update({ guion: g.filter((v) => v.decision_id !== id) }).eq("id", data[0].mesa_id);
  }
  await auditar(texto(form, "proyecto_id"), "eliminar_decision", "decision", id, { codigo: data[0].codigo });
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", `${data[0].codigo} borrada.`);
}

// ───────────── hipótesis de sesión y minuta ─────────────

/** Rama de sesión: copia de un escenario para probar cambios en vivo, sin tocar el oficial. */
export async function crearRama(form: FormData) {
  const ruta = texto(form, "ruta");
  const mesa = texto(form, "mesa_id");
  const base = uuid(texto(form, "base_id"));
  if (!base) volver(ruta, "error", "Elige el escenario de partida.");
  const s = await supa();
  const { data, error } = await s.schema("org").rpc("escenario_rama", { p_mesa: mesa, p_base: base, p_nombre: texto(form, "nombre") || null });
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "crear_rama", "escenario", data, { mesa, base });
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", "Hipótesis creada: ábrela para editarla y proyéctala desde aquí.");
}

export async function publicarMinuta(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "mesa_id");
  if (texto(form, "guardia_ok") !== "1") volver(ruta, "error", "La minuta tiene algo que no puede salir al cliente: corrígelo primero.");
  if (texto(form, "requiere_confirmar") === "1" && form.get("confirmo") !== "on") volver(ruta, "error", "Confirma que los nombres señalados pueden ir en la minuta.");
  const s = await supa();
  const { error } = await s.schema("entregables").rpc("publicar_minuta", { p_mesa: id, p_plazo: texto(form, "plazo") || null });
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "publicar_minuta", "mesa", id, { plazo: texto(form, "plazo") });
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", "Minuta publicada en el portal: el comité ya puede confirmarla.");
}

export async function retirarMinuta(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "mesa_id");
  const s = await supa();
  const { error } = await s.schema("entregables").rpc("retirar_minuta", { p_mesa: id });
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(texto(form, "proyecto_id"), "retirar_minuta", "mesa", id);
  revalidatePath(ruta.split("?")[0]);
  volver(ruta, "ok", "Minuta retirada del portal.");
}
