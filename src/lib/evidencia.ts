import { supa } from "@/lib/supabase/server";

export type HallazgoFila = {
  id: string; codigo: string; titulo: string; enunciado: string; dimension: string; tipo: string; area_id: string | null;
  impacto: string | null; estado: string; sensible: boolean; origen: string; creado_en: string; validado_en: string | null;
  fusionado_en_id: string | null; motivo_descarte: string | null; minuta_id: string | null;
};

/** Catálogos del proyecto que usan hallazgos y entrevistas (áreas, entrevistas, documentos, preguntas guía). */
export async function catalogosEvidencia(proyectoId: string) {
  const s = await supa();
  const [areas, ents, docs, pgs] = await Promise.all([
    s.schema("core").from("area").select("id, codigo, nombre, orden").eq("proyecto_id", proyectoId).order("orden").order("codigo"),
    s.schema("evidencia").from("entrevista").select("id, codigo, area, area_id, estado, serie").eq("proyecto_id", proyectoId).order("codigo"),
    s.schema("evidencia").from("documento").select("id, titulo, categoria").eq("proyecto_id", proyectoId).order("titulo"),
    s.schema("entregables").from("pregunta_guia").select("id, codigo, texto, estado, origen, orden").eq("proyecto_id", proyectoId).order("orden"),
  ]);
  return {
    areas: areas.data ?? [],
    entrevistas: (ents.data ?? []).filter((e) => e.estado !== "cancelada"),
    documentos: docs.data ?? [],
    preguntas: (pgs.data ?? []).filter((p) => p.estado === "activa"),
  };
}

/** Color de calor (0..1) sobre el acento, legible en claro y oscuro. */
export function calor(v: number) {
  if (v <= 0) return "transparent";
  return `color-mix(in oklab, var(--accent) ${Math.round(18 + v * 72)}%, transparent)`;
}
