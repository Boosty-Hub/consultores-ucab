// Visuales del diagnóstico (M5): flujo fuente → dimensión → tipo, ranking de tensiones y mapa de citas.
// Funciones puras: reciben hallazgos y fuentes ya filtrados y enmascarados; sirven en servidor y en cliente.

export type HallazgoDx = { id: string; codigo: string; titulo: string; dimension: string; tipo: string; area_id: string | null; impacto: string | null; estado: string };
export type FuenteDx = { hallazgo_id: string; tipo: string; entrevista_id: string | null; documento_id: string | null; t_inicio_s: number | null; cita_verificada: boolean | null };
export type EntrevistaDx = { id: string; codigo: string; area_id: string | null; area: string | null };

// ───────────── flujo (Sankey) ─────────────

export type NodoFlujo = { id: string; etiqueta: string; columna: 0 | 1 | 2; valor: number; color: string | null };
export type EnlaceFlujo = { de: string; a: string; valor: number; dimension: string };
export type Flujo = { nodos: NodoFlujo[]; enlaces: EnlaceFlujo[]; citas: number };

/**
 * Cada banda es una cita (una fuente de un hallazgo): sale de su fuente (la entrevista, o su área, o «Documentos»),
 * pasa por la dimensión del hallazgo y llega a su tipo. El ancho es el número de citas.
 */
export function flujo(o: {
  hallazgos: HallazgoDx[]; fuentes: FuenteDx[]; entrevistas: Map<string, EntrevistaDx>; areas: Map<string, { codigo: string; nombre: string }>;
  dims: string[]; etiquetaDim: (d: string) => string; tipos: Record<string, { label: string }>; agrupar: "entrevista" | "area"; colores: string[]; otro: string;
}): Flujo {
  const hDe = new Map(o.hallazgos.map((h) => [h.id, h]));
  const fuenteDe = (f: FuenteDx): [string, string] => {
    if (f.entrevista_id) {
      const e = o.entrevistas.get(f.entrevista_id);
      if (!e) return ["f:otra", "Otra entrevista"];
      if (o.agrupar === "entrevista") return [`f:${e.id}`, e.codigo];
      const a = e.area_id ? o.areas.get(e.area_id) : null;
      return a ? [`f:a:${e.area_id}`, a.codigo] : e.area ? [`f:t:${e.area}`, e.area] : ["f:sin", "Sin área"];
    }
    return ["f:doc", "Documentos"];
  };
  const nodos = new Map<string, NodoFlujo>();
  const enlaces = new Map<string, EnlaceFlujo>();
  const sumar = (de: string, a: string, dimension: string) => {
    const k = `${de}→${a}`;
    const x = enlaces.get(k) ?? { de, a, valor: 0, dimension };
    x.valor++; enlaces.set(k, x);
  };
  const colorDim = new Map(o.dims.map((d, i) => [d, o.colores[i] ?? o.otro]));
  let citas = 0;
  for (const f of o.fuentes) {
    const h = hDe.get(f.hallazgo_id);
    if (!h) continue;
    citas++;
    const [fid, fl] = fuenteDe(f);
    const did = `d:${h.dimension}`, tid = `t:${h.tipo}`;
    if (!nodos.has(fid)) nodos.set(fid, { id: fid, etiqueta: fl, columna: 0, valor: 0, color: null });
    if (!nodos.has(did)) nodos.set(did, { id: did, etiqueta: o.etiquetaDim(h.dimension), columna: 1, valor: 0, color: colorDim.get(h.dimension) ?? o.otro });
    if (!nodos.has(tid)) nodos.set(tid, { id: tid, etiqueta: o.tipos[h.tipo]?.label ?? h.tipo, columna: 2, valor: 0, color: null });
    nodos.get(fid)!.valor++; nodos.get(did)!.valor++; nodos.get(tid)!.valor++;
    sumar(fid, did, h.dimension); sumar(did, tid, h.dimension);
  }
  // Orden estable: fuentes por etiqueta (documentos al final), dimensiones en el orden del proyecto, tipos en el del catálogo.
  const ordenDim = new Map(o.dims.map((d, i) => [`d:${d}`, i]));
  const ordenTipo = new Map(Object.keys(o.tipos).map((t, i) => [`t:${t}`, i]));
  const lista = [...nodos.values()].sort((a, b) => a.columna - b.columna
    || (a.columna === 0 ? (a.id === "f:doc" ? 1 : 0) - (b.id === "f:doc" ? 1 : 0) || a.etiqueta.localeCompare(b.etiqueta, "es") : 0)
    || (a.columna === 1 ? (ordenDim.get(a.id) ?? 99) - (ordenDim.get(b.id) ?? 99) : 0)
    || (a.columna === 2 ? (ordenTipo.get(a.id) ?? 99) - (ordenTipo.get(b.id) ?? 99) : 0));
  return { nodos: lista, enlaces: [...enlaces.values()], citas };
}

export type PlanoFlujo = {
  ancho: number; alto: number;
  nodos: (NodoFlujo & { x: number; y: number; h: number })[];
  bandas: (EnlaceFlujo & { d: string; ancho: number; y0: number; y1: number })[];
};

/** Posiciones del Sankey: tres columnas, alto de nodo proporcional a sus citas, bandas apiladas en el orden de los nodos. */
export function planoFlujo(f: Flujo, o: { ancho: number; altoMin?: number; nodoW?: number; gap?: number }): PlanoFlujo {
  const nodoW = o.nodoW ?? 12, gap = o.gap ?? 10;
  const cols = [0, 1, 2].map((c) => f.nodos.filter((n) => n.columna === c));
  const maxN = Math.max(1, ...cols.map((c) => c.length));
  const alto = Math.max(o.altoMin ?? 260, maxN * 34 + 40);
  const util = alto - (maxN - 1) * gap;
  const escala = f.citas ? util / f.citas : 0;
  const xs = [150, (o.ancho - nodoW) / 2, o.ancho - 150 - nodoW];
  const nodos: PlanoFlujo["nodos"] = [];
  for (const [c, col] of cols.entries()) {
    const total = col.reduce((a, n) => a + n.valor * escala, 0) + (col.length - 1) * gap;
    let y = (alto - total) / 2;
    for (const n of col) { const h = Math.max(2, n.valor * escala); nodos.push({ ...n, x: xs[c], y, h }); y += h + gap; }
  }
  const pos = new Map(nodos.map((n) => [n.id, n]));
  const salida = new Map(nodos.map((n) => [n.id, n.y])), entrada = new Map(nodos.map((n) => [n.id, n.y]));
  const idx = new Map(nodos.map((n, i) => [n.id, i]));
  const orden = [...f.enlaces].sort((a, b) => (idx.get(a.de)! - idx.get(b.de)!) || (idx.get(a.a)! - idx.get(b.a)!));
  const bandas: PlanoFlujo["bandas"] = [];
  for (const e of orden) {
    const de = pos.get(e.de)!, a = pos.get(e.a)!;
    const w = e.valor * escala;
    const y0 = salida.get(e.de)! + w / 2, y1 = entrada.get(e.a)! + w / 2;
    salida.set(e.de, salida.get(e.de)! + w); entrada.set(e.a, entrada.get(e.a)! + w);
    const x0 = de.x + nodoW, x1 = a.x, mx = (x0 + x1) / 2;
    bandas.push({ ...e, ancho: Math.max(1, w), y0, y1, d: `M${x0},${y0} C${mx},${y0} ${mx},${y1} ${x1},${y1}` });
  }
  return { ancho: o.ancho, alto, nodos, bandas };
}

// ───────────── ranking de tensiones ─────────────

export type Tension = { h: HallazgoDx; entrevistas: number; documentos: number; areas: number; citas: number };

/** Hallazgos que no son fortalezas, ordenados por cuántas fuentes distintas los sostienen (y luego por áreas e impacto). */
export function tensiones(hallazgos: HallazgoDx[], fuentes: FuenteDx[], entrevistas: Map<string, EntrevistaDx>, peso: (h: HallazgoDx) => number): Tension[] {
  const out: Tension[] = [];
  for (const h of hallazgos) {
    if (h.tipo === "fortaleza") continue;
    const fs = fuentes.filter((f) => f.hallazgo_id === h.id);
    const ents = new Set(fs.map((f) => f.entrevista_id).filter(Boolean) as string[]);
    const docs = new Set(fs.map((f) => f.documento_id).filter(Boolean));
    const areas = new Set([...ents].map((e) => entrevistas.get(e)?.area_id ?? entrevistas.get(e)?.area).filter(Boolean));
    if (h.area_id) areas.add(h.area_id);
    out.push({ h, entrevistas: ents.size, documentos: docs.size, areas: areas.size, citas: fs.length });
  }
  return out.sort((a, b) => (b.entrevistas + b.documentos) - (a.entrevistas + a.documentos) || b.areas - a.areas || peso(b.h) - peso(a.h) || a.h.codigo.localeCompare(b.h.codigo));
}
