"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";

/** Agrega preguntas guía pegadas en bloque (una por línea). El código PG-01… lo asigna la base. */
export async function agregarPreguntasGuia(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const origen = texto(form, "origen") === "cliente" ? "cliente" : "equipo";
  const lineas = texto(form, "preguntas").split(/\r?\n/).map((l) => l.trim().replace(/^(PG-?\d+[.:)]?|\d+[.)]|[-•])\s*/i, "")).filter((l) => l.length >= 10);
  if (!lineas.length) volver(ruta, "error", "Escribe al menos una pregunta (10 caracteres o más).");
  const s = await supa();
  for (const t of lineas) {
    const { error } = await s.schema("entregables").from("pregunta_guia").insert({ proyecto_id: proyectoId, texto: t.slice(0, 600), origen });
    if (error) volver(ruta, "error", mensajeError(error));
  }
  await auditar(proyectoId, "agregar_preguntas_guia", "pregunta_guia", proyectoId, { n: lineas.length, origen });
  revalidatePath(ruta);
  volver(ruta, "ok", `${lineas.length} pregunta(s) guía agregada(s).`);
}

export async function editarPreguntaGuia(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const cambios: Record<string, unknown> = {};
  const accion = texto(form, "accion");
  if (accion === "retirar") cambios.estado = "retirada";
  else if (accion === "activar") cambios.estado = "activa";
  else {
    const t = texto(form, "texto");
    if (t.length < 10) volver(ruta, "error", "La pregunta es muy corta.");
    cambios.texto = t;
    cambios.origen = texto(form, "origen") === "cliente" ? "cliente" : "equipo";
  }
  const { data, error } = await s.schema("entregables").from("pregunta_guia").update(cambios).eq("id", id).select("proyecto_id, codigo").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "editar_pregunta_guia", "pregunta_guia", id, { codigo: data.codigo, ...cambios });
  revalidatePath(ruta);
  volver(ruta, "ok", `${data.codigo} actualizada.`);
}
