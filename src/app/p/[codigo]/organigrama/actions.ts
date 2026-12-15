"use server";
import { revalidatePath } from "next/cache";
import { supa } from "@/lib/supabase/server";
import { auditar, mensajeError, texto, volver } from "@/lib/acciones";

/** Criterios de los indicadores de estructura (config.estructura): banda de tramo, tipos que cuentan como staff, profundidad máxima. */
export async function guardarEstructura(form: FormData) {
  const ruta = texto(form, "ruta");
  const id = texto(form, "proyecto_id");
  const min = Number(texto(form, "tramo_min")), max = Number(texto(form, "tramo_max"));
  const prof = texto(form, "profundidad_max");
  if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max < min || max > 50) volver(ruta, "error", "La banda de tramo va de un número entero a otro mayor o igual (p. ej. 4 a 7).");
  if (prof && (!Number.isInteger(Number(prof)) || Number(prof) < 1 || Number(prof) > 20)) volver(ruta, "error", "La profundidad máxima es un número entero de 1 a 20, o vacía.");
  const s = await supa();
  const { data: actual } = await s.schema("core").from("proyecto").select("config").eq("id", id).single();
  const config = { ...((actual?.config ?? {}) as Record<string, unknown>) };
  config.estructura = { tramo: [min, max], tipos_staff: form.getAll("tipos_staff").map(String).filter(Boolean), profundidad_max: prof ? Number(prof) : null };
  const { error } = await s.schema("core").from("proyecto").update({ config }).eq("id", id);
  if (error) volver(ruta, "error", mensajeError(error));
  await auditar(id, "editar_criterios_estructura", "proyecto", id, config.estructura as Record<string, unknown>);
  revalidatePath(ruta);
  volver(ruta, "ok", "Criterios guardados: los indicadores ya los usan.");
}
