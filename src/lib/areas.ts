import { supa } from "@/lib/supabase/server";

export type ResumenArea = {
  id: string; codigo: string; nombre: string;
  entrevistas: { plan: number; realizadas: number };
  hallazgos: { vivos: number; validados: number; porDimension: Record<string, number> };
  citas: number; documentosCitados: number;
  nivel: "debil" | "media" | "solida";
};

export const NIVEL_EVIDENCIA = {
  debil: { label: "Evidencia débil", tono: "bad" },
  media: { label: "Evidencia media", tono: "warn" },
  solida: { label: "Evidencia sólida", tono: "ok" },
} as const;

/**
 * Resumen de evidencia por área. Regla de nivel (simple y explicable):
 * sólida = 2+ entrevistas realizadas y 5+ hallazgos validados; débil = sin entrevistas o sin hallazgos; media = lo demás.
 */
export async function resumenAreas(proyectoId: string, veEvidencia: boolean): Promise<ResumenArea[]> {
  const s = await supa();
  const ev = s.schema("evidencia");
  const [{ data: areas }, { data: ents }, hall, fuentes] = await Promise.all([
    s.schema("core").from("area").select("id, codigo, nombre").eq("proyecto_id", proyectoId).order("orden").order("codigo"),
    ev.from("entrevista").select("id, area_id, serie, estado").eq("proyecto_id", proyectoId),
    veEvidencia ? ev.from("hallazgo").select("id, area_id, dimension, estado").eq("proyecto_id", proyectoId).in("estado", ["propuesto", "validado"]) : Promise.resolve({ data: [] as { id: string; area_id: string | null; dimension: string; estado: string }[] }),
    veEvidencia ? ev.from("hallazgo_fuente").select("hallazgo_id, cita_verificada, documento_id").eq("proyecto_id", proyectoId) : Promise.resolve({ data: [] as { hallazgo_id: string; cita_verificada: boolean; documento_id: string | null }[] }),
  ]);
  return (areas ?? []).map((a) => {
    const ea = (ents ?? []).filter((e) => e.area_id === a.id && e.serie === "E" && e.estado !== "cancelada");
    const realizadas = ea.filter((e) => !["por_agendar", "agendada"].includes(e.estado)).length;
    const ha = (hall.data ?? []).filter((h) => h.area_id === a.id);
    const ids = new Set(ha.map((h) => h.id));
    const fa = (fuentes.data ?? []).filter((x) => ids.has(x.hallazgo_id));
    const validados = ha.filter((h) => h.estado === "validado").length;
    const porDimension: Record<string, number> = {};
    for (const h of ha) porDimension[h.dimension] = (porDimension[h.dimension] ?? 0) + 1;
    const nivel = !realizadas || !ha.length ? "debil" : realizadas >= 2 && validados >= 5 ? "solida" : "media";
    return {
      id: a.id, codigo: a.codigo, nombre: a.nombre,
      entrevistas: { plan: ea.length, realizadas },
      hallazgos: { vivos: ha.length, validados, porDimension },
      citas: fa.filter((x) => x.cita_verificada).length,
      documentosCitados: new Set(fa.filter((x) => x.documento_id).map((x) => x.documento_id)).size,
      nivel,
    };
  });
}
