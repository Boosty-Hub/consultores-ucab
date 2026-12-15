// Sin dependencias de servidor: lo usan el admin, el portal y el acta.
import type { BloqueR, EntregableR } from "@/lib/informe-campos";

/** Validación del comité en rondas (spec-portal §3.10 y §5). Los estados los cambian solo funciones de la base. */
export type Veredicto = "valida" | "ajustes" | "no_valida";
export const VEREDICTOS: Record<Veredicto, { label: string; corto: string; tono: "ok" | "warn" | "bad" }> = {
  valida: { label: "Valida", corto: "Valida", tono: "ok" },
  ajustes: { label: "Valida con ajustes", corto: "Ajustes", tono: "warn" },
  no_valida: { label: "No valida", corto: "No valida", tono: "bad" },
};
export const ESTADOS_RONDA = {
  abierta: { label: "En revisión del comité", tono: "warn" },
  en_revision_ucab: { label: "UCAB responde las notas", tono: "info" },
  en_confirmacion: { label: "En confirmación", tono: "warn" },
  cerrada: { label: "Cerrada", tono: "ok" },
  cancelada: { label: "Cancelada", tono: "muted" },
} as const;
export const ESTADOS_VALIDACION = {
  pendiente: { label: "Pendiente", tono: "muted" },
  borrador: { label: "En borrador", tono: "info" },
  enviada: { label: "Enviada", tono: "ok" },
  confirmada: { label: "Confirmada", tono: "ok" },
} as const;
export const ESTADOS_NOTA = {
  borrador: { label: "Borrador (solo tú la ves)", tono: "muted" },
  por_revisar: { label: "Por responder", tono: "warn" },
  se_incorpora: { label: "Se incorpora", tono: "ok" },
  no_se_incorpora: { label: "No se incorpora", tono: "bad" },
  requiere_consulta: { label: "Requiere consulta", tono: "info" },
  confirmada: { label: "Confirmada", tono: "ok" },
} as const;
export const CONSOLIDADO = {
  en_validacion: { label: "En validación", tono: "muted" },
  validada: { label: "Validada", tono: "ok" },
  con_ajustes: { label: "Validada con ajustes", tono: "warn" },
  no_validada: { label: "No validada", tono: "bad" },
} as const;

export type EstadoRonda = keyof typeof ESTADOS_RONDA;
export type VersionInfo = { id: string; numero: number; etiqueta: string; hash: string; congelado_en: string };
export type IntegranteR = { perfil_id: string; nombre: string; estado: keyof typeof ESTADOS_VALIDACION; enviada_en: string | null; confirmada_en: string | null; yo: boolean; veredictos: Record<string, Veredicto> };
export type NotaR = { id: string; perfil_id: string; autor: string; mia: boolean; seccion: string; ancla_id: string | null; ancla_texto: string | null; version: string; version_id: string; tipo: "escrita" | "consulta"; texto: string; estado: keyof typeof ESTADOS_NOTA; respuesta: string | null; respondida_en: string | null; creada_en: string; publicada_en: string | null };
export type RondaDatos = {
  ronda: { id: string; numero: number; estado: EstadoRonda; resultado: "validada" | "no_validada" | null; plazo: string; plazo_respuesta: string | null; secciones: string[]; preguntas: Record<string, string>; abierta_en: string; confirmacion_en: string | null; cerrada_en: string | null; resumen: string | null; motivo_cancelacion: string | null; publicacion_id: string | null; proyecto_id: string; entregable_id: string };
  proyecto: { codigo: string; cliente: string | null; pausas: { desde: string; hasta: string }[] };
  entregable: { codigo: string; titulo: string };
  version: VersionInfo;
  version_final: VersionInfo | null;
  documento: EntregableR;
  documento_final: EntregableR | null;
  integrantes: IntegranteR[];
  notas: NotaR[];
  consolidado: Record<string, keyof typeof CONSOLIDADO>;
  historia: { en: string; accion: string; actor: string | null; detalle: Record<string, unknown> }[];
  yo: { equipo: boolean; integrante: boolean; reciente: boolean; puede_editar: boolean; puede_confirmar: boolean };
};

export const HISTORIA: Record<string, string> = {
  ronda_abrir: "abrió la ronda", ronda_enviar: "envió su validación", ronda_todas_enviaron: "todas las integrantes enviaron",
  ronda_confirmacion: "pasó a confirmación con la versión", ronda_confirmar: "confirmó", ronda_cerrar: "cerró la ronda",
  ronda_cancelar: "canceló la ronda", ronda_reabrir_validacion: "reabrió la validación de una integrante", ronda_resumen: "editó el resumen ejecutivo", portal_descargar_paquete: "descargó el paquete para Presidencia", informe_descargar_paquete: "descargó el paquete para Presidencia", informe_descargar_acta: "descargó el acta",
};

/** Id del bloque para anclar notas: el estable si la versión lo trae, si no su posición. */
export const idBloque = (b: BloqueR, i: number) => b.id ?? `b${i + 1}`;

/** Texto corto de un bloque, para el ancla de una nota y para mostrar «antes». */
export function extractoBloque(b: BloqueR): string {
  const t = b.tipo === "texto" || b.tipo === "nota_interna" ? b.md : b.tipo === "hallazgo" ? `${b.codigo} · ${b.titulo}` : b.tabla.titulo;
  const limpio = t.replace(/[*_#>-]+/g, " ").replace(/\s+/g, " ").trim();
  return limpio.length > 160 ? `${limpio.slice(0, 157)}…` : limpio;
}

export type Diferencia = { cambia: Map<string, BloqueR | null>; quitados: BloqueR[] };

/**
 * Diferencias de una sección entre dos versiones, bloque por bloque. Con ids estables se empareja por id; si alguna
 * versión no los trae, por posición. `cambia`: id del bloque nuevo → bloque anterior (null si es nuevo).
 */
export function diferenciaSeccion(antes: BloqueR[], despues: BloqueR[]): Diferencia {
  const clave = (b: BloqueR) => JSON.stringify({ ...b, id: undefined });
  const conIds = antes.every((b) => b.id) && despues.every((b) => b.id);
  const cambia = new Map<string, BloqueR | null>();
  if (conIds) {
    const A = new Map(antes.map((b) => [b.id!, b]));
    despues.forEach((b) => { const a = A.get(b.id!); if (!a) cambia.set(b.id!, null); else if (clave(a) !== clave(b)) cambia.set(b.id!, a); });
    const ids = new Set(despues.map((b) => b.id));
    return { cambia, quitados: antes.filter((b) => !ids.has(b.id)) };
  }
  despues.forEach((b, i) => { const a = antes[i]; if (!a) cambia.set(idBloque(b, i), null); else if (clave(a) !== clave(b)) cambia.set(idBloque(b, i), a); });
  return { cambia, quitados: antes.slice(despues.length) };
}

/** Días hábiles (lunes a viernes) entre hoy y el plazo, sin contar las pausas del proyecto. Negativo si venció. */
export function diasHabiles(hoy: string, plazo: string, pausas: { desde: string; hasta: string }[] = []): number {
  const d = (s: string) => new Date(`${s}T12:00:00Z`);
  const enPausa = (x: Date) => { const s = x.toISOString().slice(0, 10); return pausas.some((p) => s >= p.desde && s <= p.hasta); };
  const habil = (x: Date) => x.getUTCDay() % 6 !== 0 && !enPausa(x);
  const a = d(hoy), b = d(plazo);
  const signo = b >= a ? 1 : -1;
  let n = 0;
  for (let x = new Date(a); signo > 0 ? x < b : x > b; x.setUTCDate(x.getUTCDate() + signo)) {
    const y = new Date(x); y.setUTCDate(y.getUTCDate() + signo);
    if (habil(signo > 0 ? y : x)) n += signo;
  }
  return n;
}

/** Suma días hábiles a una fecha (para proponer el plazo al abrir la ronda). */
export function sumarHabiles(desde: string, n: number, pausas: { desde: string; hasta: string }[] = []): string {
  const x = new Date(`${desde}T12:00:00Z`);
  let k = 0;
  while (k < n) {
    x.setUTCDate(x.getUTCDate() + 1);
    const s = x.toISOString().slice(0, 10);
    if (x.getUTCDay() % 6 !== 0 && !pausas.some((p) => s >= p.desde && s <= p.hasta)) k++;
  }
  return x.toISOString().slice(0, 10);
}
