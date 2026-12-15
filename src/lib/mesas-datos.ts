// Lectura de mesas y decisiones con la sesión del usuario (la RLS manda).
import { supa } from "@/lib/supabase/server";
import { guionDe, type Decision, type Mesa } from "@/lib/mesas";

const COLS_MESA = "id, numero, codigo, titulo, objetivo, fecha, lugar, hito_id, estado, guion, minuta, cerrada_en, creado_en, minuta_publicada_en, plazo_confirmacion";
const COLS_DEC = "id, codigo, numero, mesa_id, clase, tema, pregunta, contexto, opciones, recomendacion, opcion_elegida, resultado, criterio_comite, estado, responsable, vence, sensible, registrado_en_mesa, escenario_aplicado, aplicada_en, creado_en, actualizado_en";

const aMesa = (m: Record<string, unknown>) => ({ ...m, guion: guionDe(m.guion) }) as Mesa;

export async function mesasDe(proyectoId: string) {
  const s = await supa();
  const { data } = await s.schema("entregables").from("mesa").select(COLS_MESA).eq("proyecto_id", proyectoId).order("numero");
  return (data ?? []).map(aMesa);
}

export async function mesaPorId(id: string) {
  const s = await supa();
  const { data } = await s.schema("entregables").from("mesa").select(`${COLS_MESA}, proyecto_id`).eq("id", id).maybeSingle();
  return data ? (aMesa(data) as Mesa & { proyecto_id: string }) : null;
}

export async function decisionesDe(proyectoId: string, mesaId?: string) {
  const s = await supa();
  let q = s.schema("entregables").from("decision").select(COLS_DEC).eq("proyecto_id", proyectoId);
  if (mesaId) q = q.eq("mesa_id", mesaId);
  const { data } = await q.order("numero");
  return (data ?? []).map((d) => ({ ...d, opciones: Array.isArray(d.opciones) ? d.opciones : [] })) as Decision[];
}

/** Hallazgos enlazados a decisiones (solo quien lee evidencia; para los demás la RLS devuelve vacío). */
export async function enlacesHallazgos(decisionIds: string[]) {
  if (!decisionIds.length) return new Map<string, string[]>();
  const s = await supa();
  const { data } = await s.schema("entregables").from("decision_hallazgo").select("decision_id, hallazgo_id").in("decision_id", decisionIds);
  const m = new Map<string, string[]>();
  for (const r of data ?? []) m.set(r.decision_id, [...(m.get(r.decision_id) ?? []), r.hallazgo_id]);
  return m;
}

/** Hallazgos vivos para enlazar (título enmascarado por quien llama). */
export async function hallazgosParaEnlazar(proyectoId: string) {
  const s = await supa();
  const { data } = await s.schema("evidencia").from("hallazgo").select("id, codigo, titulo, estado").eq("proyecto_id", proyectoId).in("estado", ["propuesto", "validado"]).order("numero");
  return (data ?? []) as { id: string; codigo: string; titulo: string; estado: string }[];
}
