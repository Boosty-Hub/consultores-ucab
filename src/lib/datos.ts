import { notFound } from "next/navigation";
import { supa } from "@/lib/supabase/server";

export type Proyecto = {
  id: string;
  codigo: string;
  nombre: string;
  objetivo: string | null;
  alcance: string[];
  fuera_alcance: string[];
  reglas_discurso: string[];
  vocabulario_vetado: string[];
  config: { ia_habilitada?: boolean; atribucion_citas?: string; dimensiones?: string[]; pausas?: { desde: string; hasta: string }[]; entregable_1?: string };
  inicio: string | null;
  estado: string;
  cliente: { nombre: string } | null;
};

export async function proyectoPorCodigo(codigo: string) {
  const s = await supa();
  const { data } = await s
    .schema("core")
    .from("proyecto")
    .select("id, codigo, nombre, objetivo, alcance, fuera_alcance, reglas_discurso, vocabulario_vetado, config, inicio, estado, cliente:cliente_id(nombre)")
    .eq("codigo", codigo.toUpperCase())
    .maybeSingle();
  if (!data) notFound();
  return data as unknown as Proyecto;
}

export async function rolEnProyecto(proyectoId: string): Promise<string | null> {
  const s = await supa();
  const { data } = await s.schema("core").rpc("rol_en_proyecto", { p_proyecto: proyectoId });
  return (data as string | null) ?? null;
}

export const ESTADOS_ENTREVISTA: Record<string, { label: string; tono: "ok" | "warn" | "bad" | "info" | "muted" }> = {
  por_agendar: { label: "Por agendar", tono: "muted" },
  agendada: { label: "Agendada", tono: "info" },
  realizada: { label: "Realizada", tono: "info" },
  cargada: { label: "Cargada", tono: "info" },
  rechazada: { label: "Archivo rechazado", tono: "bad" },
  por_mapear: { label: "Mapear hablantes", tono: "warn" },
  en_proceso_ia: { label: "Generando minuta", tono: "info" },
  error_ia: { label: "Error de IA", tono: "bad" },
  minuta_borrador: { label: "Minuta por revisar", tono: "warn" },
  revisada: { label: "Revisada", tono: "ok" },
  cerrada: { label: "Cerrada", tono: "ok" },
  cancelada: { label: "Cancelada", tono: "muted" },
};

export const BLOQUES: Record<string, string> = {
  A: "Estrategia y gobierno corporativo",
  B: "Estructura y talento",
  C: "Procesos de operación",
  D: "Sistemas",
  E: "Marco normativo y cumplimiento",
  F: "Gobierno del proyecto",
};

export const ESTADOS_REQ: Record<string, { label: string; color: string }> = {
  recibido: { label: "Recibido", color: "var(--ok)" },
  parcial: { label: "Parcial", color: "var(--warn)" },
  no_existe: { label: "No existe", color: "var(--bad)" },
  fisico: { label: "Entrega física", color: "var(--info)" },
  solicitado: { label: "Pendiente", color: "var(--surface-2)" },
};

export function diasHasta(fecha: string | undefined | null): number | null {
  if (!fecha) return null;
  const d = new Date(fecha + "T00:00:00-04:00").getTime() - Date.now();
  return Math.ceil(d / 86400000);
}

// ───────────────────────── F1 · catálogos de evidencia ─────────────────────────

export const DIMENSIONES: Record<string, string> = {
  estrategia: "Estrategia",
  estructura: "Estructura",
  gobernanza: "Gobernanza",
  procesos: "Procesos",
  sistemas: "Sistemas",
  talento: "Talento",
};
export const etiquetaDimension = (d: string | null | undefined) => (d ? DIMENSIONES[d] ?? d : "—");

export const TIPOS_HALLAZGO: Record<string, { label: string; tono: string }> = {
  brecha: { label: "Brecha", tono: "warn" },
  duplicidad: { label: "Duplicidad", tono: "warn" },
  vacio: { label: "Vacío", tono: "bad" },
  cuello_botella: { label: "Cuello de botella", tono: "bad" },
  tension: { label: "Tensión", tono: "warn" },
  fortaleza: { label: "Fortaleza", tono: "ok" },
};

export const ESTADOS_HALLAZGO: Record<string, { label: string; tono: string }> = {
  propuesto: { label: "Propuesto", tono: "info" },
  validado: { label: "Validado", tono: "ok" },
  descartado: { label: "Descartado", tono: "muted" },
  fusionado: { label: "Fusionado", tono: "muted" },
};

export const IMPACTOS: Record<string, { label: string; peso: number }> = {
  alto: { label: "Alto", peso: 3 },
  medio: { label: "Medio", peso: 2 },
  bajo: { label: "Bajo", peso: 1 },
};

export const NIVELES: Record<string, string> = {
  vp_ejecutiva: "VP ejecutiva",
  vp: "VP",
  gerencia: "Gerencia",
  especialista: "Especialista",
  otro: "Otro",
};

export const TIPOS_HITO: Record<string, string> = {
  entrega: "Entrega",
  comite: "Comité",
  reunion: "Reunión",
  corte: "Corte",
};

export const ESTADOS_HITO: Record<string, { label: string; tono: string }> = {
  previsto: { label: "Previsto", tono: "info" },
  cumplido: { label: "Cumplido", tono: "ok" },
  reprogramado: { label: "Reprogramado", tono: "warn" },
  cancelado: { label: "Cancelado", tono: "muted" },
};

/** Fecha de hoy en Caracas (YYYY-MM-DD). */
export function hoyCaracas() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
}

const FECHA_CORTA = new Intl.DateTimeFormat("es-VE", { day: "numeric", month: "short", timeZone: "UTC" });
/** «16 nov» a partir de YYYY-MM-DD (sin corrimiento de zona). */
export function fechaCorta(iso: string | null | undefined) {
  return iso ? FECHA_CORTA.format(new Date(iso + "T00:00:00Z")).replace(".", "") : "—";
}

export function dimensionesDe(p: { config: { dimensiones?: string[] } }) {
  return p.config.dimensiones?.length ? p.config.dimensiones : Object.keys(DIMENSIONES);
}
