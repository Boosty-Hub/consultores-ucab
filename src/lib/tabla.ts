import { entradasZip, fuenteBuffer, leerEntrada } from "@/lib/zip";

/**
 * Lector de tablas sin dependencias: Excel (.xlsx, que por dentro es un ZIP con XML) y CSV.
 * Devuelve cada hoja como una matriz de celdas (texto, número o vacío), con las fórmulas ya calculadas
 * (Excel guarda el último resultado). Las fechas salen como texto «aaaa-mm-dd».
 */
export type Celda = string | number | null;
export type Hoja = { nombre: string; oculta: boolean; filas: Celda[][] };

const MAX_FILAS = 20_000;
const MAX_COLUMNAS = 120;

const ENTIDADES: Record<string, string> = { lt: "<", gt: ">", amp: "&", quot: '"', apos: "'" };
function xmlTexto(t: string) {
  return t.replace(/&(#x[0-9a-f]+|#\d+|lt|gt|amp|quot|apos);/gi, (_, e: string) =>
    e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10)) : ENTIDADES[e.toLowerCase()] ?? _);
}
function atributos(t: string) {
  const out: Record<string, string> = {};
  for (const m of t.matchAll(/([\w:]+)\s*=\s*"([^"]*)"/g)) out[m[1]] = xmlTexto(m[2]);
  return out;
}
/** Texto de un nodo con formato (<t>…</t> sueltos o en tramos <r>), sin la guía fonética. */
function textoRico(t: string) {
  return [...t.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => xmlTexto(m[1])).join("");
}
function columna(ref: string) {
  let n = 0;
  for (const ch of ref.replace(/\d+$/, "").toUpperCase()) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

// Formatos de número de Excel que son fechas (los de fábrica y cualquier formato propio con d, m o y fuera de comillas).
const FECHAS_DE_FABRICA = new Set([14, 15, 16, 17, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
function esFormatoFecha(codigo: string) {
  const limpio = codigo.replace(/"[^"]*"|\[[^\]]*\]|\\./g, "");
  return /[dy]/i.test(limpio) || (/m/i.test(limpio) && !/[0#]/.test(limpio));
}
function fechaDeSerie(v: number) {
  const d = new Date(Date.UTC(1899, 11, 30) + Math.round(v * 86_400_000));
  return Number.isNaN(d.getTime()) ? v : d.toISOString().slice(0, 10);
}

export async function leerXlsx(buf: Buffer): Promise<Hoja[]> {
  const fuente = fuenteBuffer(buf);
  let entradas;
  try { entradas = await entradasZip(fuente); }
  catch { throw new Error("No es un Excel .xlsx válido. Si es un .xls antiguo, guárdalo como .xlsx o .csv."); }
  const porNombre = new Map(entradas.map((e) => [e.nombre.replace(/^\/+/, ""), e]));
  const leer = async (n: string) => { const e = porNombre.get(n); return e ? (await leerEntrada(fuente, e)).toString("utf8") : null; };

  const libro = await leer("xl/workbook.xml");
  if (!libro) throw new Error("El archivo no tiene hojas de Excel.");
  const rels = (await leer("xl/_rels/workbook.xml.rels")) ?? "";
  const destino = new Map([...rels.matchAll(/<Relationship\b([^>]*)\/?>/g)].map((m) => { const a = atributos(m[1]); return [a.Id, a.Target] as const; }));

  const compartidos = [...((await leer("xl/sharedStrings.xml")) ?? "").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textoRico(m[1]));

  // Estilos: qué índice de estilo (s="n") es una fecha.
  const estilos = (await leer("xl/styles.xml")) ?? "";
  const propios = new Map([...estilos.matchAll(/<numFmt\b([^>]*)\/?>/g)].map((m) => { const a = atributos(m[1]); return [Number(a.numFmtId), a.formatCode ?? ""] as const; }));
  const xfs = /<cellXfs\b[^>]*>([\s\S]*?)<\/cellXfs>/.exec(estilos)?.[1] ?? "";
  const estiloFecha = [...xfs.matchAll(/<xf\b([^>]*?)\/?>/g)].map((m) => {
    const id = Number(atributos(m[1]).numFmtId ?? 0);
    return FECHAS_DE_FABRICA.has(id) || (propios.has(id) && esFormatoFecha(propios.get(id)!));
  });

  const hojas: Hoja[] = [];
  for (const m of libro.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const a = atributos(m[1]);
    const rid = a["r:id"] ?? Object.entries(a).find(([k]) => k.endsWith(":id"))?.[1];
    let ruta = rid ? destino.get(rid) : undefined;
    if (!ruta) continue;
    ruta = ruta.startsWith("/") ? ruta.slice(1) : `xl/${ruta}`;
    const xml = await leer(ruta.replace(/\/\.\//g, "/"));
    if (!xml) continue;
    const filas: Celda[][] = [];
    let siguiente = 0;
    for (const f of xml.matchAll(/<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g)) {
      const r = Number(atributos(f[1]).r ?? siguiente + 1) - 1;
      siguiente = r + 1;
      if (r >= MAX_FILAS) break;
      const fila: Celda[] = [];
      let col = 0;
      for (const c of (f[2] ?? "").matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const at = atributos(c[1]);
        const i = at.r ? columna(at.r) : col;
        col = i + 1;
        if (i >= MAX_COLUMNAS) continue;
        const cuerpo = c[2] ?? "";
        const v = /<v>([\s\S]*?)<\/v>/.exec(cuerpo)?.[1];
        let valor: Celda = null;
        if (at.t === "s") valor = v !== undefined ? compartidos[Number(v)] ?? null : null;
        else if (at.t === "inlineStr") valor = textoRico(/<is>([\s\S]*?)<\/is>/.exec(cuerpo)?.[1] ?? "");
        else if (at.t === "str") valor = v !== undefined ? xmlTexto(v) : null;
        else if (at.t === "b") valor = v === "1" ? "VERDADERO" : "FALSO";
        else if (at.t === "e") valor = null;
        else if (v !== undefined && v !== "") {
          const n = Number(v);
          valor = Number.isNaN(n) ? xmlTexto(v) : estiloFecha[Number(at.s ?? 0)] ? fechaDeSerie(n) : n;
        }
        // Los saltos de línea se conservan (una celda con varias unidades, una por línea); el resto del espacio se colapsa.
        if (typeof valor === "string") { valor = valor.replace(/[^\S\n]+/g, " ").replace(/ *\n[\s]*/g, "\n").trim(); if (!valor) valor = null; }
        fila[i] = valor;
      }
      filas[r] = Array.from(fila, (x) => x ?? null);
    }
    hojas.push({ nombre: a.name ?? `Hoja ${hojas.length + 1}`, oculta: a.state === "hidden" || a.state === "veryHidden", filas: Array.from(filas, (x) => x ?? []) });
  }
  if (!hojas.length) throw new Error("No se encontraron hojas en el archivo.");
  return hojas;
}

/** CSV con separador detectado (punto y coma, coma o tabulador) y comillas. Prueba UTF-8 y, si no cuadra, Latin-1. */
export function leerCsv(buf: Buffer, nombre = "Hoja 1"): Hoja[] {
  let t = buf.toString("utf8");
  if (t.includes("�")) t = buf.toString("latin1");
  t = t.replace(/^﻿/, "");
  const primera = t.split(/\r?\n/, 1)[0] ?? "";
  const sep = [";", "\t", ","].map((c) => ({ c, n: primera.split(c).length })).sort((a, b) => b.n - a.n)[0].c;
  const filas: Celda[][] = [];
  let fila: Celda[] = [], campo = "", comillas = false;
  const cerrarCampo = () => { const v = campo.trim(); fila.push(v ? v : null); campo = ""; };
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (comillas) {
      if (ch === '"' && t[i + 1] === '"') { campo += '"'; i++; }
      else if (ch === '"') comillas = false;
      else campo += ch;
    } else if (ch === '"' && !campo.trim()) comillas = true;
    else if (ch === sep) cerrarCampo();
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && t[i + 1] === "\n") i++;
      cerrarCampo(); filas.push(fila.slice(0, MAX_COLUMNAS)); fila = [];
      if (filas.length >= MAX_FILAS) break;
    } else campo += ch;
  }
  if (campo || fila.length) { cerrarCampo(); filas.push(fila.slice(0, MAX_COLUMNAS)); }
  return [{ nombre, oculta: false, filas }];
}

export async function leerTabla(buf: Buffer, archivo: string): Promise<Hoja[]> {
  if (/\.(csv|txt)$/i.test(archivo)) return leerCsv(buf, archivo.replace(/\.[^.]+$/, ""));
  if (/\.(xlsx|xlsm)$/i.test(archivo)) return leerXlsx(buf);
  if (/\.xls$/i.test(archivo)) throw new Error("Formato .xls antiguo: ábrelo en Excel y guárdalo como .xlsx o .csv.");
  throw new Error("Solo se leen tablas en .xlsx o .csv.");
}

/**
 * Número de una celda: acepta 1.234,5 · 1,234.5 · 12,5 % · (texto vacío = null). Devuelve NaN si no es número.
 * Un porcentaje escrito como texto («6,12 %») vuelve como fracción (0,0612), igual que lo guarda Excel.
 */
export function aNumero(v: Celda): number | null {
  if (v === null) return null;
  if (typeof v === "number") return v;
  let t = v.replace(/[\s ]/g, "").replace(/^[$€£]|[$€£]$|^Bs\.?|^USD/i, "");
  if (!t || t === "-" || t === "—") return null;
  const pct = t.endsWith("%");
  if (pct) t = t.slice(0, -1);
  if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, "");
  else if (/^-?\d*,\d+$/.test(t)) t = t.replace(",", ".");
  const n = /^-?(\d+\.?\d*|\.\d+)$/.test(t) ? Number(t) : NaN;
  return pct && !Number.isNaN(n) ? n / 100 : n;
}

export const textoCelda = (v: Celda) => (v === null ? "" : typeof v === "number" ? String(Math.round(v * 1e6) / 1e6) : v);

/**
 * Fila de encabezado probable (índice desde 0): la primera, entre las 25 primeras, con al menos dos celdas
 * de texto y ningún número, seguida de alguna fila con datos. Los títulos de una sola celda quedan arriba.
 */
export function filaEncabezado(filas: Celda[][]) {
  for (let i = 0; i < Math.min(filas.length, 25); i++) {
    const llenas = (filas[i] ?? []).filter((v) => v !== null);
    if (llenas.length >= 2 && llenas.every((v) => typeof v === "string") && filas.slice(i + 1).some((f) => f?.some((v) => v !== null))) return i;
  }
  return Math.max(0, filas.findIndex((f) => f?.some((v) => v !== null)));
}
