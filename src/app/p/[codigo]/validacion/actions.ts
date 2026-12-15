"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { texto, volver } from "@/lib/acciones";

/**
 * Validación del comité, lado UCAB. Los cambios de estado los hacen funciones de la base (entregables.ronda_*),
 * que revisan el rol y registran en auditoría con el actor real.
 */
async function rpc(ruta: string, fn: string, args: Record<string, unknown>, ok: string, ancla = "") {
  const s = await supa();
  const { error } = await s.schema("entregables").rpc(fn, args);
  if (error) volver(`${ruta}${ancla}`, "error", error.message);
  revalidatePath(ruta.split("?")[0]);
  volver(`${ruta}${ancla}`, "ok", ok);
}

export async function abrirRonda(form: FormData) {
  const ruta = texto(form, "volver") || texto(form, "ruta");
  const secciones = form.getAll("secciones").map(String);
  const preguntas = Object.fromEntries(secciones.map((c) => [c, texto(form, `pregunta_${c}`).slice(0, 500)]).filter(([, q]) => q));
  const s = await supa();
  const { data, error } = await s.schema("entregables").rpc("ronda_abrir", {
    p_publicacion: texto(form, "publicacion_id"), p_secciones: secciones, p_preguntas: preguntas,
    p_plazo: texto(form, "plazo") || null, p_plazo_respuesta: texto(form, "plazo_respuesta") || null,
  });
  if (error) volver(ruta, "error", error.message);
  const codigo = ruta.split("/")[2];
  volver(`/p/${codigo}/validacion/${data}`, "ok", "Ronda abierta: el comité ya la ve en su portal.");
}

export async function responderNota(form: FormData) {
  await rpc(texto(form, "ruta"), "nota_responder", { p_nota: texto(form, "nota"), p_estado: texto(form, "estado"), p_respuesta: texto(form, "respuesta") }, "Respuesta guardada: el comité la ve en su portal.", `#n-${texto(form, "nota")}`);
}

export async function aConfirmacion(form: FormData) {
  await rpc(texto(form, "ruta"), "ronda_a_confirmacion", { p_ronda: texto(form, "ronda"), p_version: texto(form, "version") }, "La ronda pasó a confirmación: el comité revisa los cambios y confirma.");
}

export async function cerrarRonda(form: FormData) {
  await rpc(texto(form, "ruta"), "ronda_cerrar", { p_ronda: texto(form, "ronda"), p_resultado: texto(form, "resultado"), p_resumen: texto(form, "resumen") }, "Ronda cerrada. El acta está lista.");
}

export async function guardarResumen(form: FormData) {
  await rpc(texto(form, "ruta"), "ronda_resumen", { p_ronda: texto(form, "ronda"), p_resumen: texto(form, "resumen") }, "Resumen ejecutivo guardado.");
}

export async function cancelarRonda(form: FormData) {
  await rpc(texto(form, "ruta"), "ronda_cancelar", { p_ronda: texto(form, "ronda"), p_motivo: texto(form, "motivo") }, "Ronda cancelada.");
}

export async function reabrirValidacion(form: FormData) {
  await rpc(texto(form, "ruta"), "validacion_reabrir", { p_validacion: texto(form, "validacion") }, "Validación reabierta: la integrante puede corregir y volver a enviar.");
}
