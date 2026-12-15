// M13 · Mesas de trabajo y decisiones: tipos, etiquetas y el guion de vistas. Sin dependencias de servidor.

export const ESTADOS_MESA: Record<string, { label: string; tono: string }> = {
  preparacion: { label: "En preparación", tono: "muted" },
  lista: { label: "Lista", tono: "info" },
  en_curso: { label: "En curso", tono: "warn" },
  cerrada: { label: "Cerrada", tono: "ok" },
};

export const CLASES_DECISION: Record<string, { label: string; nota: string }> = {
  decision: { label: "Decisión", nota: "Pregunta con opciones y resultado" },
  acuerdo: { label: "Acuerdo", nota: "Consenso sin opciones formales" },
  accion: { label: "Acción", nota: "Compromiso con responsable y fecha" },
  pendiente: { label: "Pendiente", nota: "No se resolvió o se eleva" },
};

export const ESTADOS_DECISION: Record<string, { label: string; tono: string }> = {
  abierta: { label: "Abierta", tono: "warn" },
  acordada: { label: "Acordada", tono: "ok" },
  aplazada: { label: "Aplazada", tono: "muted" },
  escala: { label: "Escala a Presidencia", tono: "info" },
  descartada: { label: "Descartada", tono: "bad" },
  cumplida: { label: "Cumplida", tono: "ok" },
};

export type Opcion = { texto: string; pros?: string; contras?: string; escenario_id?: string | null };

export type Decision = {
  id: string; codigo: string; numero: number; mesa_id: string | null; clase: string; tema: string | null; pregunta: string; contexto: string | null;
  opciones: Opcion[]; recomendacion: string | null; opcion_elegida: number | null; resultado: string | null; criterio_comite: string | null;
  estado: string; responsable: string | null; vence: string | null; sensible: boolean; registrado_en_mesa: boolean;
  escenario_aplicado: string | null; aplicada_en: string | null; creado_en: string; actualizado_en: string;
};

export type Mesa = {
  id: string; numero: number; codigo: string; titulo: string; objetivo: string | null; fecha: string | null; lugar: string | null; hito_id: string | null;
  estado: string; guion: Vista[]; minuta: string | null; cerrada_en: string | null; creado_en: string; minuta_publicada_en: string | null; plazo_confirmacion: string | null;
};

/** Una vista del guion de la mesa: se arma con datos vivos al presentar, no es una lámina estática. */
export type Vista = { id: string; tipo: TipoVista; titulo?: string; cuerpo?: string; escenario_id?: string; con?: string; decision_id?: string; mostrar_recomendacion?: boolean; nota?: string; minutos?: number };
export type TipoVista = "texto" | "escenario" | "comparar" | "tablero" | "decision";

export const TIPOS_VISTA: Record<TipoVista, { label: string; nota: string }> = {
  texto: { label: "Texto", nota: "Portada, agenda o un mensaje clave" },
  escenario: { label: "Organigrama de un escenario", nota: "Con las marcas frente a la estructura actual" },
  comparar: { label: "Diferencias entre escenarios", nota: "Lista de cambios con su motivo" },
  tablero: { label: "Tablero de escenarios", nota: "Métricas con semáforo frente al actual" },
  decision: { label: "Pregunta de decisión", nota: "Opciones, recomendación y resultado" },
};

/** Limpia el guion leído de la base (jsonb) a vistas válidas. */
export function guionDe(v: unknown): Vista[] {
  if (!Array.isArray(v)) return [];
  return v.filter((x): x is Vista => !!x && typeof x === "object" && typeof (x as Vista).id === "string" && (x as Vista).tipo in TIPOS_VISTA);
}

export function tituloVista(v: Vista, nombres: { escenario: (id?: string) => string; decision: (id?: string) => string }) {
  if (v.titulo) return v.titulo;
  switch (v.tipo) {
    case "texto": return "Texto";
    case "escenario": return nombres.escenario(v.escenario_id);
    case "comparar": return `${nombres.escenario(v.escenario_id)} frente a ${v.con && v.con !== "actual" ? nombres.escenario(v.con) : "la estructura actual"}`;
    case "tablero": return "Tablero de escenarios";
    case "decision": return nombres.decision(v.decision_id);
  }
}

/** ISO → valor de <input type="datetime-local"> en hora de Caracas (UTC-4 fijo). */
export const localCaracas = (iso: string | null) => (iso ? new Date(new Date(iso).getTime() - 4 * 3600e3).toISOString().slice(0, 16) : "");

/** Fecha y hora de la mesa, legible y en hora de Caracas. */
export const fechaMesa = (iso: string | null) =>
  iso ? new Intl.DateTimeFormat("es-VE", { timeZone: "America/Caracas", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }).format(new Date(iso)) : "Sin fecha";

export const VEREDICTOS_MINUTA: Record<string, { label: string; tono: string }> = {
  valida: { label: "Valida", tono: "ok" },
  ajustes: { label: "Valida con ajustes", tono: "warn" },
  no_valida: { label: "No valida", tono: "bad" },
};

/** Suma días hábiles (lunes a viernes) a una fecha AAAA-MM-DD. */
export function sumarHabiles(fecha: string, n: number) {
  const d = new Date(`${fecha}T12:00:00Z`);
  for (let k = 0; k < n; ) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6 !== 0) k++; }
  return d.toISOString().slice(0, 10);
}

export const ESTADOS_ESCENARIO_RAMA: Record<string, { label: string; tono: string }> = {
  borrador: { label: "Borrador de sesión", tono: "warn" },
  en_revision: { label: "En revisión", tono: "info" },
  congelado: { label: "Congelada", tono: "ok" },
  descartado: { label: "Descartada", tono: "muted" },
};
