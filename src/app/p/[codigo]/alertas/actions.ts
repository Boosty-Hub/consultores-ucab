"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";
import { REGLAS, evaluarReglas } from "@/lib/reglas";

export async function evaluarAhora(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  if (!p) volver(ruta, "error", "Proyecto no encontrado.");
  const r = await evaluarReglas(s, proyectoId, (p.config ?? {}) as Record<string, unknown>);
  await auditar(proyectoId, "alertas_evaluar", "proyecto", proyectoId, r);
  revalidatePath(ruta);
  const partes = [`${r.nuevas} nueva(s)`, `${r.abiertas} siguen abiertas`, `${r.resueltas} resuelta(s) solas`];
  if (r.errores.length) volver(ruta, "error", `Reglas evaluadas con errores: ${r.errores.slice(0, 2).join("; ")}`);
  volver(ruta, "ok", `Reglas evaluadas: ${partes.join(" · ")}.`);
}

export async function descartarAlerta(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const motivo = texto(form, "motivo").slice(0, 1000);
  if (motivo.length < 3) volver(ruta, "error", "Escribe por qué se descarta (queda en el registro).");
  const s = await supa();
  const { data: u } = await s.auth.getUser();
  const { data, error } = await s.schema("evidencia").from("alerta")
    .update({ estado: "descartada", motivo, revisada_por: u.user?.id, revisada_en: new Date().toISOString() })
    .eq("id", id).select("proyecto_id, regla").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "alerta_descartar", "alerta", id, { regla: data.regla, motivo });
  revalidatePath(ruta);
  volver(ruta, "ok", "Alerta descartada.");
}

export async function reabrirAlerta(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "id");
  const s = await supa();
  const { data, error } = await s.schema("evidencia").from("alerta").update({ estado: "abierta", motivo: null, hallazgo_id: null }).eq("id", id).select("proyecto_id, regla").single();
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(data.proyecto_id, "alerta_reabrir", "alerta", id, { regla: data.regla });
  revalidatePath(ruta);
  volver(ruta, "ok", "Alerta reabierta.");
}

/** Activa o desactiva reglas y ajusta umbrales (solo PM o socio: la RLS de core.proyecto lo exige). */
export async function guardarReglas(form: FormData) {
  const ruta = texto(form, "ruta");
  const proyectoId = texto(form, "proyecto_id");
  const s = await supa();
  const { data: p } = await s.schema("core").from("proyecto").select("config").eq("id", proyectoId).maybeSingle();
  if (!p) volver(ruta, "error", "Proyecto no encontrado.");
  const reglas = Object.fromEntries(REGLAS.map((r) => {
    const u = Number(texto(form, `umbral_${r.clave}`));
    return [r.clave, { activa: form.get(`activa_${r.clave}`) === "on", ...(r.umbral && Number.isFinite(u) ? { umbral: Math.min(r.umbral.max, Math.max(r.umbral.min, u)) } : {}) }];
  }));
  const { data: upd, error } = await s.schema("core").from("proyecto").update({ config: { ...(p.config ?? {}), reglas_cruce: reglas } }).eq("id", proyectoId).select("id");
  if (error) volver(ruta, "error", mensajeError(error));
  if (!upd?.length) volver(ruta, "error", "Solo la PM o el socio ajustan las reglas.");
  await auditar(proyectoId, "reglas_cruce_editar", "proyecto", proyectoId, { reglas });
  revalidatePath(ruta);
  volver(ruta, "ok", "Reglas guardadas. Pulsa «Evaluar ahora» para aplicarlas.");
}
