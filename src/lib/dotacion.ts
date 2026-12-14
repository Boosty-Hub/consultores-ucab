import { aNumero, filaEncabezado, textoCelda, type Celda, type Hoja } from "@/lib/tabla";
import { llaveUnidad, normalizar } from "@/lib/unidades";
import { DIMENSIONES, MEDIDA, MEDIDAS, type ColumnaVista, type ConfigTabla, type HojaVista } from "@/lib/dotacion-medidas";

export * from "@/lib/dotacion-medidas";

const palabras = (t: string) => ` ${normalizar(t)} `;
/** La etiqueta más larga contenida (como palabras completas) en el texto. */
function mejorEtiqueta<T extends { etiquetas: readonly string[] }>(texto: string, opciones: readonly T[]) {
  const t = palabras(texto);
  let mejor: { o: T; largo: number } | null = null;
  for (const o of opciones) for (const e of o.etiquetas) {
    if (t.includes(` ${e} `) && (!mejor || e.length > mejor.largo)) mejor = { o, largo: e.length };
  }
  return mejor?.o ?? null;
}

/**
 * Vista de cada hoja para el mapeo: fila de encabezado, columnas con su tipo, ejemplos y una sugerencia de campo.
 * `esUnidad` dice si un texto es una unidad del catálogo (una columna de texto donde la mayoría lo es se sugiere como unidad).
 */
export function vistaHojas(hojas: Hoja[], filaFija: number | null, esUnidad: (t: string) => boolean): HojaVista[] {
  return hojas.map((h) => {
    const e = filaFija ? Math.max(0, filaFija - 1) : filaEncabezado(h.filas);
    const cab = h.filas[e] ?? [];
    const datos = h.filas.slice(e + 1).filter((f) => f.some((v) => v !== null));
    const titulo = [h.nombre, ...h.filas.slice(0, e).flat().filter((v): v is string => typeof v === "string")].join(" · ");
    const ancho = Math.max(cab.length, ...datos.slice(0, 200).map((f) => f.length), 0);
    const columnas: ColumnaVista[] = [];
    for (let i = 0; i < ancho; i++) {
      const vals = datos.map((f) => f[i] ?? null).filter((v) => v !== null);
      const encabezado = textoCelda(cab[i] ?? null);
      if (!encabezado && !vals.length) continue;
      const nums = vals.filter((v) => { const n = aNumero(v); return n !== null && !Number.isNaN(n); }).length;
      const tipo = !vals.length ? "vacia" : nums >= vals.length * 0.8 ? "numero" : "texto";
      let sugerido = "";
      if (tipo === "numero") sugerido = mejorEtiqueta(encabezado, MEDIDAS)?.clave ?? "";
      else if (tipo === "texto") {
        sugerido = mejorEtiqueta(encabezado, DIMENSIONES)?.clave ?? "";
        if (!sugerido) {
          const muestra = [...new Set(vals.slice(0, 60).map((v) => String(v)))];
          if (muestra.length && muestra.filter(esUnidad).length >= muestra.length * 0.5) sugerido = "unidad";
        }
      }
      columnas.push({ indice: i, encabezado, tipo, ejemplos: [...new Set(vals.slice(0, 30).map(textoCelda))].slice(0, 3), sugerido });
    }
    // Una sola columna de números sin sugerencia: la medida que nombre el título de la hoja («Rotación 2026» → rotación).
    const sinSug = columnas.filter((c) => c.tipo === "numero" && !c.sugerido);
    if (sinSug.length === 1 && !columnas.some((c) => MEDIDA.has(c.sugerido))) sinSug[0].sugerido = mejorEtiqueta(titulo, MEDIDAS)?.clave ?? "";
    const firma = columnas.map((c) => `${c.indice}:${c.tipo}`).join(",");
    return { nombre: h.nombre, oculta: h.oculta, filas: datos.length, encabezado: e + 1, titulo, columnas, firma };
  });
}

export type DatoLeido = { hoja: string; fila: number; periodo: string | null; ruta: string[]; cargo: string | null; medida: string; valor: number };
export type Lectura = {
  datos: DatoLeido[];
  filas: number;
  ignoradas: { hoja: string; fila: number; texto: string }[];
  sinValores: number;
  errores: { hoja: string; fila: number; columna: string; valor: string }[];
  totales: Record<string, number>;           // total de control: lo que dicen las filas «total» del archivo
  hojasSinColumnas: string[];
};

/** Período como texto comparable: meses en minúscula, fechas «aaaa-mm», números de año tal cual. */
export function periodoDe(v: Celda) {
  if (v === null) return null;
  if (typeof v === "number") return String(v);
  const f = /^(\d{4})-(\d{2})-\d{2}$/.exec(v);
  if (f) return `${f[1]}-${f[2]}`;
  return normalizar(v) || null;
}

/** Aplica el mapeo a las hojas elegidas y devuelve los datos en formato largo (una fila por medida). */
export function leerConMapeo(hojas: Hoja[], cfg: ConfigTabla): Lectura {
  const out: Lectura = { datos: [], filas: 0, ignoradas: [], sinValores: 0, errores: [], totales: {}, hojasSinColumnas: [] };
  const ignorar = cfg.ignorar.map(normalizar).filter(Boolean);
  for (const h of hojas.filter((x) => cfg.hojas.includes(x.nombre))) {
    const e = cfg.fila_encabezado ? cfg.fila_encabezado - 1 : filaEncabezado(h.filas);
    const cab = (h.filas[e] ?? []).map((v) => normalizar(textoCelda(v)));
    // Cada columna del mapeo se busca por su encabezado; si esta hoja lo escribe distinto, por su posición.
    const col = cfg.columnas.filter((c) => c.campo).map((c) => {
      const n = normalizar(c.encabezado);
      const iguales = n ? cab.flatMap((x, i) => (x === n ? [i] : [])) : [];
      return { ...c, i: iguales.length === 1 ? iguales[0] : c.indice };
    });
    if (!col.length) { out.hojasSinColumnas.push(h.nombre); continue; }
    const unidades = col.filter((c) => c.campo === "unidad");
    const cargo = col.find((c) => c.campo === "cargo");
    const periodo = col.find((c) => c.campo === "periodo");
    const medidas = col.filter((c) => MEDIDA.has(c.campo));
    const arriba = new Map<number, Celda>();
    for (let r = e + 1; r < h.filas.length; r++) {
      const f = h.filas[r] ?? [];
      if (!f.some((v) => v !== null)) continue;
      const primerTexto = normalizar(String(f.find((v) => typeof v === "string") ?? ""));
      const regla = ignorar.find((x) => primerTexto === x || primerTexto.startsWith(`${x} `));
      if (regla) {
        out.ignoradas.push({ hoja: h.nombre, fila: r + 1, texto: String(f.find((v) => typeof v === "string")) });
        if (regla.startsWith("total")) for (const m of medidas) {
          const n = aNumero(f[m.i] ?? null);
          if (n !== null && !Number.isNaN(n) && MEDIDA.get(m.campo)!.tipo !== "tasa") out.totales[m.campo] = (out.totales[m.campo] ?? 0) + n;
        }
        continue;
      }
      const celda = (i: number, heredar: boolean) => {
        let v = f[i] ?? null;
        if (v === null && heredar && cfg.rellenar) v = arriba.get(i) ?? null;
        if (v !== null) arriba.set(i, v);
        return v;
      };
      const ruta: string[] = [];
      for (const u of unidades) {
        const t = textoCelda(celda(u.i, true)).trim();
        if (t && (!ruta.length || llaveUnidad(ruta[ruta.length - 1]) !== llaveUnidad(t))) ruta.push(t.slice(0, 300));
      }
      const c = cargo ? textoCelda(celda(cargo.i, true)).trim().slice(0, 300) || null : null;
      const per = cfg.periodo.origen === "hoja" ? periodoDe(h.nombre)
        : cfg.periodo.origen === "fijo" ? periodoDe(cfg.periodo.valor ?? null)
        : cfg.periodo.origen === "columna" && periodo ? periodoDe(celda(periodo.i, false)) : null;
      let alguno = false;
      for (const m of medidas) {
        const v = f[m.i] ?? null;
        const n = aNumero(v);
        if (n === null) continue;
        if (Number.isNaN(n)) { out.errores.push({ hoja: h.nombre, fila: r + 1, columna: m.encabezado || `columna ${m.i + 1}`, valor: textoCelda(v).slice(0, 60) }); continue; }
        out.datos.push({ hoja: h.nombre, fila: r + 1, periodo: per, ruta, cargo: c, medida: m.campo, valor: n });
        alguno = true;
      }
      if (alguno) out.filas++; else out.sinValores++;
    }
  }
  return out;
}

/**
 * Valor agregado por medida: los flujos se suman; las existencias se suman dentro de cada período y, si hay
 * varios períodos, se promedian (no tiene sentido sumar la plantilla de enero con la de febrero); las tasas no se agregan.
 */
export function agregar(datos: { medida: string; valor: number; periodo: string | null }[]) {
  const flujo: Record<string, number> = {};
  const porPeriodo = new Map<string, Map<string, number>>();
  for (const d of datos) {
    const t = MEDIDA.get(d.medida)?.tipo;
    if (t === "flujo") flujo[d.medida] = (flujo[d.medida] ?? 0) + Number(d.valor);
    else if (t === "existencia") {
      const m = porPeriodo.get(d.medida) ?? new Map<string, number>();
      m.set(d.periodo ?? "", (m.get(d.periodo ?? "") ?? 0) + Number(d.valor));
      porPeriodo.set(d.medida, m);
    }
  }
  const out: Record<string, { valor: number; periodos: number }> = {};
  for (const [k, v] of Object.entries(flujo)) out[k] = { valor: v, periodos: 1 };
  for (const [k, m] of porPeriodo) out[k] = { valor: [...m.values()].reduce((a, b) => a + b, 0) / m.size, periodos: m.size };
  return out;
}

