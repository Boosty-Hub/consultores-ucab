"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { TIPOS_HITO, ESTADOS_HITO } from "@/lib/datos";

const FECHA = /^\d{4}-\d{2}-\d{2}$/;

export async function crearHito(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const titulo = texto(form, "titulo");
  const fecha = texto(form, "fecha");
  const tipo = texto(form, "tipo");
  if (titulo.length < 3 || !FECHA.test(fecha) || !(tipo in TIPOS_HITO)) volver(ruta, "error", "Completa título, fecha y tipo.");
  const s = await supa();
  const { data: fase } = await s.schema("core").from("fase").select("id").eq("proyecto_id", proyectoId).lte("inicio", fecha).gte("fin", fecha).maybeSingle();
  const { data, error } = await s.schema("core").from("hito").insert({
    proyecto_id: proyectoId, fase_id: fase?.id ?? null, tipo, titulo, fecha,
    publicable: form.get("publicable") === "on", notas: texto(form, "notas") || null,
  }).select("id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(proyectoId, "crear_hito", "hito", data.id, { titulo, fecha });
  revalidatePath(ruta);
  volver(ruta, "ok", "Hito agregado.");
}

export async function actualizarHito(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const estado = texto(form, "estado");
  const fecha = texto(form, "fecha");
  if (!(estado in ESTADOS_HITO) || !FECHA.test(fecha)) volver(ruta, "error", "Estado o fecha no válidos.");
  const s = await supa();
  const { data, error } = await s.schema("core").from("hito").update({ estado, fecha, publicable: form.get("publicable") === "on" }).eq("id", id).select("proyecto_id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "editar_hito", "hito", id, { estado, fecha });
  revalidatePath(ruta);
  volver(ruta, "ok", "Hito actualizado.");
}

export async function guardarSemana(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("core").from("semana")
    .update({ agenda: texto(form, "agenda") || null, acuerdos: texto(form, "acuerdos") || null })
    .eq("id", id).select("proyecto_id, numero").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "sesion_semanal", "semana", id, { numero: data.numero });
  revalidatePath(ruta);
  volver(ruta, "ok", "Sesión semanal guardada.");
}

export async function actualizarFase(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const inicio = texto(form, "inicio");
  const fin = texto(form, "fin");
  if (!FECHA.test(inicio) || !FECHA.test(fin) || fin < inicio) volver(ruta, "error", "Revisa las fechas de la fase.");
  const s = await supa();
  const { data, error } = await s.schema("core").from("fase")
    .update({ nombre: texto(form, "nombre"), inicio, fin, nota: texto(form, "nota") || null })
    .eq("id", id).select("proyecto_id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "editar_fase", "fase", id, { inicio, fin });
  revalidatePath(ruta);
  volver(ruta, "ok", "Fase actualizada.");
}
