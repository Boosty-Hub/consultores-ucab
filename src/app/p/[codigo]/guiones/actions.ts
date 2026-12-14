"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { NIVELES } from "@/lib/datos";

export async function crearGuion(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const codigoProyecto = texto(form, "codigo_proyecto");
  const codigo = "G-" + texto(form, "codigo").toUpperCase().replace(/^G-/, "").replace(/[^A-Z0-9-]/g, "");
  const nombre = texto(form, "nombre");
  const nivel = texto(form, "nivel");
  if (codigo.length < 3 || nombre.length < 3 || !(nivel in NIVELES)) volver(ruta, "error", "Completa código, nombre y nivel.");
  const s = await supa();
  const { data, error } = await s.schema("evidencia").from("guion")
    .insert({ proyecto_id: proyectoId, codigo, nombre, nivel, objetivo: texto(form, "objetivo") || null })
    .select("id").single();
  if (error) volver(ruta, "error", error.code === "23505" ? `Ya existe el guion ${codigo}.` : mensajeError(error));
  await auditar(proyectoId, "crear_guion", "guion", data.id, { codigo });
  redirect(`/p/${codigoProyecto}/guiones/${data.id}`);
}

export async function cambiarEstadoGuion(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const estado = texto(form, "estado");
  if (!["borrador", "vigente", "retirado"].includes(estado)) volver(ruta, "error", "Estado no válido.");
  const s = await supa();
  const { data, error } = await s.schema("evidencia").from("guion").update({ estado }).eq("id", id).select("proyecto_id").single();
  if (error) volver(ruta, "error", error.code === "23505" ? "Ya hay otra versión vigente de este guion: retírala primero." : mensajeError(error));
  await auditar(data.proyecto_id, "estado_guion", "guion", id, { estado });
  revalidatePath(ruta);
  volver(ruta, "ok", estado === "vigente" ? "Guion vigente: ya se puede asignar a entrevistas." : "Estado actualizado.");
}

export async function crearSeccion(form: FormData) {
  const ruta = texto(form, "ruta");
  const guionId = texto(form, "guion_id");
  const proyectoId = texto(form, "proyecto_id");
  const titulo = texto(form, "titulo");
  const dimension = texto(form, "dimension");
  if (titulo.length < 3) volver(ruta, "error", "Escribe el título del bloque.");
  const s = await supa();
  const { count } = await s.schema("evidencia").from("guion_seccion").select("id", { count: "exact", head: true }).eq("guion_id", guionId);
  const { error } = await s.schema("evidencia").from("guion_seccion")
    .insert({ proyecto_id: proyectoId, guion_id: guionId, titulo, orden: (count ?? 0) + 1, dimension: /^[a-z0-9_]{2,40}$/.test(dimension) ? dimension : null });
  if (error) volver(ruta, "error", mensajeError(error));
  revalidatePath(ruta);
  volver(ruta, "ok", "Bloque agregado.");
}

export async function eliminarSeccion(form: FormData) {
  const ruta = texto(form, "ruta");
  const s = await supa();
  const { error } = await s.schema("evidencia").from("guion_seccion").delete().eq("id", texto(form, "id"));
  if (error) volver(ruta, "error", mensajeError(error));
  revalidatePath(ruta);
  volver(ruta, "ok", "Bloque eliminado con sus preguntas.");
}

/** Agrega preguntas pegadas en bloque: una por línea; las que empiezan con «*» son críticas. */
export async function agregarPreguntas(form: FormData) {
  const ruta = texto(form, "ruta");
  const seccionId = texto(form, "seccion_id");
  const proyectoId = texto(form, "proyecto_id");
  const lineas = texto(form, "preguntas").split(/\r?\n/).map((l) => l.trim().replace(/^[-•\d.)\s]+(?=\S)/, "")).filter((l) => l.replace(/^\*/, "").trim().length >= 5);
  if (!lineas.length) volver(ruta, "error", "Escribe al menos una pregunta (5 caracteres o más).");
  const s = await supa();
  const { data: sec } = await s.schema("evidencia").from("guion_seccion").select("dimension").eq("id", seccionId).single();
  const { count } = await s.schema("evidencia").from("pregunta").select("id", { count: "exact", head: true }).eq("seccion_id", seccionId);
  const filas = lineas.map((l, i) => ({
    proyecto_id: proyectoId, seccion_id: seccionId, orden: (count ?? 0) + i + 1,
    critica: l.startsWith("*"), texto: l.replace(/^\*\s*/, "").slice(0, 600), dimension: sec?.dimension ?? null,
  }));
  const { error } = await s.schema("evidencia").from("pregunta").insert(filas);
  if (error) volver(ruta, "error", mensajeError(error));
  revalidatePath(ruta);
  volver(ruta, "ok", `${filas.length} pregunta(s) agregada(s), ${filas.filter((f) => f.critica).length} crítica(s).`);
}

export async function editarPregunta(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const accion = texto(form, "accion");
  if (accion === "eliminar") {
    const { error } = await s.schema("evidencia").from("pregunta").delete().eq("id", id);
    if (error) volver(ruta, "error", mensajeError(error));
    revalidatePath(ruta);
    volver(ruta, "ok", "Pregunta eliminada.");
  }
  if (accion === "critica") {
    const { data } = await s.schema("evidencia").from("pregunta").select("critica").eq("id", id).single();
    await s.schema("evidencia").from("pregunta").update({ critica: !data?.critica }).eq("id", id);
  }
  if (accion === "subir" || accion === "bajar") {
    const { data: q } = await s.schema("evidencia").from("pregunta").select("seccion_id, orden").eq("id", id).single();
    if (q) {
      const { data: hermanas } = await s.schema("evidencia").from("pregunta").select("id, orden").eq("seccion_id", q.seccion_id).order("orden");
      const lista = hermanas ?? [];
      const i = lista.findIndex((x) => x.id === id);
      const j = accion === "subir" ? i - 1 : i + 1;
      if (i >= 0 && j >= 0 && j < lista.length) {
        const nuevo = [...lista];
        [nuevo[i], nuevo[j]] = [nuevo[j], nuevo[i]];
        await Promise.all(nuevo.map((x, k) => s.schema("evidencia").from("pregunta").update({ orden: k + 1 }).eq("id", x.id)));
      }
    }
  }
  if (accion === "texto") {
    const t = texto(form, "texto");
    if (t.length < 5) volver(ruta, "error", "La pregunta es muy corta.");
    const { error } = await s.schema("evidencia").from("pregunta").update({ texto: t }).eq("id", id);
    if (error) volver(ruta, "error", mensajeError(error));
  }
  revalidatePath(ruta);
  redirect(ruta);
}

/** Adjunta (o quita) un documento del proyecto como texto completo del guion. */
export async function adjuntarDocumento(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const documento = texto(form, "documento_id") || null;
  const s = await supa();
  const { data, error } = await s.schema("evidencia").from("guion").update({ documento_id: documento }).eq("id", id).select("proyecto_id").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "guion_documento", "guion", id, { documento });
  revalidatePath(ruta);
  volver(ruta, "ok", documento ? "Documento adjuntado al guion." : "Documento quitado del guion.");
}
