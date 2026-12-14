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
  config: {
    ia_habilitada?: boolean; atribucion_citas?: string; dimensiones?: string[]; etiquetas_dimension?: Record<string, string>;
    pausas?: { desde: string; hasta: string }[]; entregable_1?: string; bloques?: Record<string, string>;
    /** Oculta en pantalla los nombres de personas (diccionario del proyecto y equipo). No altera la base. Por defecto, sí. */
    ocultar_nombres?: boolean;
  };
  tipo: string[];
  inicio: string | null;
  fin: string | null;
  estado: string;
  cliente: { nombre: string } | null;
};

export async function proyectoPorCodigo(codigo: string) {
  const s = await supa();
  const { data } = await s
    .schema("core")
    .from("proyecto")
    .select("id, codigo, nombre, objetivo, alcance, fuera_alcance, reglas_discurso, vocabulario_vetado, config, tipo, inicio, fin, estado, cliente:cliente_id(nombre)")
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
/** Etiqueta de una dimensión: la del proyecto si la definió, la del catálogo base o la clave capitalizada. */
export function etiquetaDimension(d: string | null | undefined, p?: { config: { etiquetas_dimension?: Record<string, string> } }) {
  if (!d) return "—";
  return p?.config.etiquetas_dimension?.[d] ?? DIMENSIONES[d] ?? d.charAt(0).toUpperCase() + d.slice(1).replace(/_/g, " ");
}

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

export const TIPOS_PROYECTO: Record<string, string> = {
  T1: "Diagnóstico organizacional",
  T2: "Rediseño de estructura",
  T3: "Mapa y manual de procesos",
  T4: "Cargos y estructura patrón",
  T5: "Mixto",
};

/** Cómo se atribuyen las citas en lo que sale del equipo (configurable por proyecto). */
export const ATRIBUCION_CITAS: Record<string, { label: string; ejemplo: string }> = {
  codigo: { label: "Por código de entrevista", ejemplo: "«…» (CCC-E03)" },
  nivel: { label: "Por nivel del cargo", ejemplo: "«…» (VP de área)" },
  area: { label: "Por área", ejemplo: "«…» (Área de Tecnología)" },
  anonima: { label: "Anónima", ejemplo: "«…» (persona entrevistada)" },
};

/** Nombres de los bloques del checklist documental: los del proyecto o los de la plantilla base. */
export function bloquesDe(p: { config: { bloques?: Record<string, string> } }) {
  return { ...BLOQUES, ...(p.config.bloques ?? {}) };
}

export const ESTADOS_PROYECTO: Record<string, { label: string; tono: string }> = {
  activo: { label: "Activo", tono: "ok" },
  pausado: { label: "Pausado", tono: "warn" },
  cerrado: { label: "Cerrado", tono: "muted" },
  archivado: { label: "Archivado", tono: "muted" },
};

/** Convierte texto a clave: «Cultura y clima» → cultura_y_clima. */
export function aClave(t: string) {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 40);
}

/** Líneas no vacías de un textarea. */
export function lineas(t: string) {
  return t.split(/\r?\n/).map((x) => x.trim().replace(/^[-•*]\s*/, "")).filter(Boolean);
}

/** Día (YYYY-MM-DD) en Caracas de una marca de tiempo ISO. Evita comparar fechas UTC con «hoy» local. */
export function diaCaracas(iso: string) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date(iso));
}
