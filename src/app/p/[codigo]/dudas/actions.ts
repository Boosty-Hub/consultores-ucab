"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";

/** Dudas y decisiones pendientes del equipo: quién responde, con qué contexto y dónde se ve el dato. */
const enlaceValido = (e: string) => (/^\/[^\s]{0,300}$/.test(e) ? e : null);

export async function crearDuda(form: FormData) {
  const ruta = texto(form, "ruta"), proyectoId = texto(form, "proyecto_id");
  const pregunta = texto(form, "pregunta");
  if (pregunta.length < 10) volver(ruta, "error", "Escribe la pregunta (al menos 10 caracteres).");
  const opciones = texto(form, "opciones").split(/\r?\n/).map((x) => x.trim()).filter(Boolean).slice(0, 8).map((t) => ({ texto: t.slice(0, 300) }));
  const decide = texto(form, "decide") === "comite_cliente" ? "comite_cliente" : "equipo";
  const s = await supa();
  const { data, error } = await s.schema("org").from("decision_pendiente").insert({
    proyecto_id: proyectoId, pregunta: pregunta.slice(0, 1000), contexto: texto(form, "contexto").slice(0, 4000) || null,
    modulo: texto(form, "modulo").slice(0, 60) || null, enlace: enlaceValido(texto(form, "enlace")), opciones, decide,
    asignada_a: texto(form, "asignada_a") || null,
  }).select("id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "duda_crear", "decision_pendiente", data.id, { codigo: data.codigo });
  revalidatePath(`/p`, "layout");
  volver(ruta.split("?")[0], "ok", `Duda ${data.codigo} registrada.`);
}

export async function responderDuda(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id"), accion = texto(form, "accion");
  const resolucion = texto(form, "resolucion");
  const estado = accion === "resolver" ? "resuelta" : accion === "descartar" ? "descartada" : "abierta";
  if (estado === "resuelta" && resolucion.length < 2) volver(ruta, "error", "Escribe la respuesta o la decisión tomada.");
  const s = await supa();
  const cambios: Record<string, unknown> = { estado };
  if (estado !== "abierta") cambios.resolucion = resolucion.slice(0, 4000) || null;
  const { data, error } = await s.schema("org").from("decision_pendiente").update(cambios).eq("id", id).select("proyecto_id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, `duda_${estado === "resuelta" ? "resolver" : estado === "descartada" ? "descartar" : "reabrir"}`, "decision_pendiente", id, { codigo: data.codigo });
  revalidatePath(`/p`, "layout");
  volver(ruta, "ok", estado === "resuelta" ? `${data.codigo} respondida.` : estado === "descartada" ? `${data.codigo} descartada.` : `${data.codigo} reabierta.`);
}

export async function reasignarDuda(form: FormData) {
  const ruta = texto(form, "ruta"), id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("org").from("decision_pendiente").update({ asignada_a: texto(form, "asignada_a") || null }).eq("id", id).select("proyecto_id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "duda_reasignar", "decision_pendiente", id, { codigo: data.codigo, asignada_a: texto(form, "asignada_a") || null });
  revalidatePath(`/p`, "layout");
  volver(ruta, "ok", `${data.codigo} reasignada.`);
}
