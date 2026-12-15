import { MEDIDA } from "@/lib/dotacion-medidas";

/**
 * Cálculos de gestión que se comparan con lo declarado por el cliente (sin dependencias de servidor).
 */
export type DatoD = { periodo: string | null; medida: string; valor: number };
const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const ordenPeriodo = (p: string) => { const i = MESES.indexOf(p.toLowerCase().trim()); return i >= 0 ? String(i).padStart(2, "0") : p; };

/**
 * Valor de una medida de una tabla de dotación. Por período: los flujos y existencias se suman; una tasa se toma tal
 * cual si hay una sola fila, o se calcula como egresos / personas si la tabla los trae. Entre períodos: suma
 * (acumulado), promedio o el último.
 */
export function calcularMedida(datos: DatoD[], medida: string, agregado: string) {
  const porPeriodo = new Map<string, DatoD[]>();
  for (const d of datos) porPeriodo.set(d.periodo ?? "", [...(porPeriodo.get(d.periodo ?? "") ?? []), d]);
  const valores: { periodo: string; valor: number }[] = [];
  for (const [periodo, ds] of porPeriodo) {
    const de = (m: string) => ds.filter((d) => d.medida === m);
    const propios = de(medida);
    if (!propios.length) continue;
    let v: number;
    if (MEDIDA.get(medida)?.tipo === "tasa") {
      const eg = de("egresos"), pe = de("dotacion");
      if (propios.length === 1) v = propios[0].valor;
      else if (eg.length && pe.length && pe.reduce((a, d) => a + d.valor, 0) > 0) v = eg.reduce((a, d) => a + d.valor, 0) / pe.reduce((a, d) => a + d.valor, 0);
      else v = propios.reduce((a, d) => a + d.valor, 0) / propios.length;
    } else v = propios.reduce((a, d) => a + d.valor, 0);
    valores.push({ periodo, valor: v });
  }
  if (!valores.length) return null;
  valores.sort((a, b) => ordenPeriodo(a.periodo).localeCompare(ordenPeriodo(b.periodo)));
  const suma = valores.reduce((a, x) => a + x.valor, 0);
  const valor = agregado === "promedio" ? suma / valores.length : agregado === "ultimo" ? valores[valores.length - 1].valor : suma;
  return { valor, periodos: valores.length };
}

/** Personas que pide un estudio de carga: horas de trabajo al mes entre las horas efectivas de una persona. */
export const personasRequeridas = (horas: number, horasMes: number) => (horasMes > 0 ? horas / horasMes : 0);

/** Campos que le faltan a un registro, según la lista de obligatorios del proyecto. */
export function faltantes(r: { datos: Record<string, unknown>; unidad_texto: string | null; proceso_texto: string | null; valor_texto: string | null; codigo: string | null; nivel: string | null }, obligatorios: string[], destinos: Record<string, string>) {
  return obligatorios.filter((k) => {
    const d = destinos[k];
    if (!d) return false;
    if (d === "unidad") return !r.unidad_texto;
    if (d === "proceso") return !r.proceso_texto;
    if (d === "valor") return !r.valor_texto;
    if (d.startsWith("datos.")) { const v = r.datos[d.slice(6)]; return v === undefined || v === null || String(v).trim() === ""; }
    const v = (r as unknown as Record<string, unknown>)[d];
    return v === undefined || v === null || String(v).trim() === "";
  });
}

/** Fecha (aaaa-mm-dd, hora de Caracas) de hace N años: lo publicado antes se considera antiguo. */
export function limiteAntiguedad(anios: number) {
  const hoy = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Caracas" }).format(new Date());
  return `${Number(hoy.slice(0, 4)) - anios}${hoy.slice(4)}`;
}
