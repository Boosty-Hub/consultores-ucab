// Sin dependencias de servidor: lo usan el lienzo del organigrama (navegador) y sus pruebas.

/**
 * Organigrama (V-E1) e indicadores de estructura (V-E3 tramos, V-E4 profundidad) a partir del catálogo de unidades.
 * El dibujo es un SVG armado como texto: el mismo sirve para la pantalla y para descargarlo (SVG o PNG), sin librerías.
 * Arriba, las unidades se reparten a lo ancho; desde el nivel «apilar» sus dependientes se apilan debajo con sangría
 * (si no, 200 unidades harían un dibujo de decenas de metros de ancho).
 */

export type NodoOrg = { id: string; nombre: string; codigo: string | null; tipo: string | null; padre_id: string | null; activa: boolean; cargos: number };
export type ConfigEstructura = { tramo: [number, number]; tipos_staff: string[]; profundidad_max: number | null };
export const ESTRUCTURA_BASE: ConfigEstructura = { tramo: [4, 7], tipos_staff: [], profundidad_max: null };

export function configEstructura(config: Record<string, unknown> | null | undefined): ConfigEstructura {
  const e = (config?.estructura ?? {}) as Partial<ConfigEstructura>;
  const t = Array.isArray(e.tramo) && e.tramo.length === 2 && e.tramo.every((x) => Number.isFinite(x) && x >= 1) && e.tramo[0] <= e.tramo[1] ? e.tramo as [number, number] : ESTRUCTURA_BASE.tramo;
  return { tramo: t, tipos_staff: Array.isArray(e.tipos_staff) ? e.tipos_staff.map(String) : [], profundidad_max: Number(e.profundidad_max) > 0 ? Number(e.profundidad_max) : null };
}

export const CAJA = { w: 172, h: 62, gapH: 20, gapV: 46, ind: 22, gapL: 10 };

export function normalizar(t: string) {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Hijos por padre (las unidades cuyo superior no está en la lista cuelgan de la raíz, `null`). */
export function hijosDe(nodos: NodoOrg[]) {
  const ids = new Set(nodos.map((n) => n.id));
  const m = new Map<string | null, NodoOrg[]>();
  for (const n of nodos) {
    const k = n.padre_id && ids.has(n.padre_id) && n.padre_id !== n.id ? n.padre_id : null;
    if (!m.has(k)) m.set(k, []);
    m.get(k)!.push(n);
  }
  return m;
}

/** Nivel de cada unidad (0 = raíz), a prueba de ciclos. */
export function niveles(hijos: Map<string | null, NodoOrg[]>) {
  const nivel = new Map<string, number>();
  const ir = (p: string | null, d: number) => { for (const n of hijos.get(p) ?? []) if (!nivel.has(n.id)) { nivel.set(n.id, d); ir(n.id, d + 1); } };
  ir(null, 0);
  return nivel;
}

/** Desde qué nivel se apila: el primero cuyo nivel siguiente tiene más de `tope` unidades (si no, nunca). */
export function apilarSugerido(nodos: NodoOrg[], tope = 30) {
  const nivel = niveles(hijosDe(nodos));
  const cuenta: number[] = [];
  for (const d of nivel.values()) cuenta[d] = (cuenta[d] ?? 0) + 1;
  for (let d = 0; d < cuenta.length - 1; d++) if ((cuenta[d + 1] ?? 0) > tope) return d;
  return 99;
}

/** Parte un nombre en líneas de hasta `ancho` caracteres; corta con «…» si no cabe. */
export function partir(t: string, ancho: number, max: number) {
  const out: string[] = [];
  let l = "";
  for (const w of t.split(/\s+/).filter(Boolean)) {
    if (!l) l = w;
    else if ((l + " " + w).length <= ancho) l += " " + w;
    else { out.push(l); l = w; }
  }
  if (l) out.push(l);
  if (out.length > max) { const r = out.slice(0, max); r[max - 1] = r[max - 1].slice(0, ancho - 1).replace(/\s+\S*$/, "") + "…"; return r; }
  return out.map((x) => (x.length > ancho ? x.slice(0, ancho - 1) + "…" : x));
}

export type Caja = { n: NodoOrg; x: number; y: number; lineas: string[]; hijos: number; abierta: boolean };
export type Plano = { cajas: Caja[]; trazos: string[]; w: number; h: number };

/**
 * Ubica las cajas. `raiz` = mostrar solo esa rama (null = toda la organización). `abiertas` = unidades desplegadas.
 * `apilar` = nivel (absoluto) desde el que los dependientes se apilan en columna.
 */
export function armar(nodos: NodoOrg[], o: { raiz: string | null; abiertas: Set<string>; apilar: number }): Plano {
  const { w: W, h: H, gapH, gapV, ind, gapL } = CAJA;
  const hijos = hijosDe(nodos);
  const nivel = niveles(hijos);
  type B = { n: NodoOrg; kids: B[]; lista: boolean; w: number; h: number; total: number };
  const visto = new Set<string>();
  const medir = (n: NodoOrg, enLista: boolean): B => {
    visto.add(n.id);
    const todos = (hijos.get(n.id) ?? []).filter((k) => !visto.has(k.id));
    const lista = enLista || (nivel.get(n.id) ?? 0) >= o.apilar;
    const kids = o.abiertas.has(n.id) ? todos.map((k) => medir(k, lista)) : [];
    if (!kids.length) return { n, kids, lista, w: W, h: H, total: todos.length };
    if (lista) return { n, kids, lista, w: Math.max(W, ind + Math.max(...kids.map((k) => k.w))), h: H + kids.reduce((a, k) => a + gapL + k.h, 0), total: todos.length };
    const kw = kids.reduce((a, k) => a + k.w, 0) + gapH * (kids.length - 1);
    return { n, kids, lista, w: Math.max(W, kw), h: H + gapV + Math.max(...kids.map((k) => k.h)), total: todos.length };
  };
  const cajas: Caja[] = [], trazos: string[] = [];
  const caja = (b: B, x: number, y: number) => cajas.push({ n: b.n, x, y, lineas: partir(b.n.nombre, 25, 3), hijos: b.total, abierta: b.kids.length > 0 });
  const ubicar = (b: B, x: number, y: number): number => {
    if (b.lista || !b.kids.length) {
      caja(b, x, y);
      let cy = y + H + gapL, ultimo = 0;
      for (const k of b.kids) { ubicar(k, x + ind, cy); ultimo = cy + H / 2; trazos.push(`M${x + 12} ${ultimo}H${x + ind}`); cy += k.h + gapL; }
      if (b.kids.length) trazos.push(`M${x + 12} ${y + H}V${ultimo}`);
      return x;
    }
    const kw = b.kids.reduce((a, k) => a + k.w, 0) + gapH * (b.kids.length - 1);
    let cx = x + (b.w - kw) / 2;
    const centros: number[] = [];
    for (const k of b.kids) { centros.push(ubicar(k, cx, y + H + gapV) + W / 2); cx += k.w + gapH; }
    const medio = (centros[0] + centros[centros.length - 1]) / 2;
    const bx = Math.min(Math.max(medio - W / 2, x), x + b.w - W);
    caja(b, bx, y);
    const by = y + H + gapV / 2;
    trazos.push(`M${bx + W / 2} ${y + H}V${by}`);
    if (centros.length > 1) trazos.push(`M${centros[0]} ${by}H${centros[centros.length - 1]}`);
    for (const c of centros) trazos.push(`M${c} ${by}V${y + H + gapV}`);
    return bx;
  };
  const raices = o.raiz ? nodos.filter((n) => n.id === o.raiz) : hijos.get(null) ?? [];
  const bloques = raices.map((r) => medir(r, false));
  let x = 0;
  for (const b of bloques) { ubicar(b, x, 0); x += b.w + gapH * 2; }
  return { cajas, trazos, w: Math.max(0, x - gapH * 2), h: Math.max(0, ...bloques.map((b) => b.h)) };
}

// ───────────────────────── indicadores (V-E3, V-E4) ─────────────────────────

export type Indicadores = {
  tramo: Map<string, { linea: number; staff: number }>;
  histograma: { valor: number; ids: string[] }[];
  bajo: string[]; alto: string[];
  cumbre: string | null;
  ramas: { id: string; nombre: string; niveles: number }[];
  maxNiveles: number;
};

/** Tramo de control (reportes directos en línea; el staff configurado cuenta aparte) y profundidad por rama. Solo unidades activas. */
export function indicadores(todos: NodoOrg[], cfg: ConfigEstructura): Indicadores {
  const nodos = todos.filter((n) => n.activa);
  const hijos = hijosDe(nodos);
  const staff = new Set(cfg.tipos_staff);
  const tramo = new Map<string, { linea: number; staff: number }>();
  for (const n of nodos) {
    const ks = hijos.get(n.id) ?? [];
    const s = ks.filter((k) => k.tipo && staff.has(k.tipo)).length;
    tramo.set(n.id, { linea: ks.length - s, staff: s });
  }
  const porValor = new Map<number, string[]>();
  const bajo: string[] = [], alto: string[] = [];
  for (const [id, t] of tramo) {
    if (t.linea < 1) continue;
    if (!porValor.has(t.linea)) porValor.set(t.linea, []);
    porValor.get(t.linea)!.push(id);
    if (t.linea < cfg.tramo[0]) bajo.push(id);
    if (t.linea > cfg.tramo[1]) alto.push(id);
  }
  const maxV = Math.max(cfg.tramo[1] + 1, ...porValor.keys());
  const histograma = Array.from({ length: maxV }, (_, i) => ({ valor: i + 1, ids: porValor.get(i + 1) ?? [] }));
  // Cumbre: en los tres primeros niveles, la unidad con más dependientes directos (la que reparte la operación:
  // de ella salen las ramas cuya profundidad interesa comparar). Empate: la más alta.
  const nv = niveles(hijos);
  let cumbre: string | null = null, mejor = 1;
  for (const n of nodos) {
    const d = nv.get(n.id) ?? 99, k = (hijos.get(n.id) ?? []).length;
    if (d <= 2 && (k > mejor || (k === mejor && cumbre && d < (nv.get(cumbre) ?? 99)))) { cumbre = n.id; mejor = k; }
  }
  const alto_ = (id: string, guard = 0): number => guard > 40 ? 0 : 1 + Math.max(0, ...(hijos.get(id) ?? []).map((k) => alto_(k.id, guard + 1)));
  const ramas = (cumbre ? hijos.get(cumbre) ?? [] : hijos.get(null) ?? []).map((n) => ({ id: n.id, nombre: n.nombre, niveles: alto_(n.id) }));
  return { tramo, histograma, bajo, alto, cumbre, ramas, maxNiveles: Math.max(0, ...ramas.map((r) => r.niveles)) };
}

// ───────────────────────── dibujo ─────────────────────────

export type Colores = { fondo: string; caja: string; borde: string; texto: string; suave: string; linea: string; acento: string; alerta: string; resalte: string; series: string[]; otro: string };
export const COLORES_CLAROS: Colores = {
  fondo: "#ffffff", caja: "#ffffff", borde: "#d9e0e8", texto: "#18222d", suave: "#5a6878", linea: "#9aa9b8", acento: "#1c5d8f", alerta: "#a66d00", resalte: "#fbf0d9",
  series: ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"], otro: "#9aa9b8",
};
export const COLORES_OSCUROS: Colores = {
  fondo: "#16202a", caja: "#1c2834", borde: "#2a3846", texto: "#e6edf3", suave: "#9aa9b8", linea: "#4a5b6c", acento: "#6faee0", alerta: "#e6b04a", resalte: "#3a2f14",
  series: ["#338ced", "#e76624", "#00a888", "#d28e05", "#e24d8b", "#0aac23", "#9887ef", "#eb6263"], otro: "#5a6878",
};

const esc = (t: string) => t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Color de cada tipo de unidad, en el orden fijo del catálogo (los tipos después del octavo van en gris). */
export function colorTipo(tipos: string[], c: Colores) {
  const m = new Map(tipos.map((t, i) => [t, c.series[i] ?? c.otro]));
  return (t: string | null) => (t && m.get(t)) || c.otro;
}

/** Contenido del SVG (sin la etiqueta <svg>): conectores y cajas, con data-id para la interacción. */
export type MarcaCaja = { etiqueta: string; color: string; texto?: string };

export function dibujar(p: Plano, o: { colores: Colores; tipos: string[]; nombreTipo: Map<string, string>; ind: Indicadores; cfg: ConfigEstructura; seleccion?: string | null; resaltadas?: Set<string>; marcarTramo?: boolean; marcas?: Record<string, MarcaCaja> }) {
  const { w: W, h: H } = CAJA;
  const c = o.colores;
  const color = colorTipo(o.tipos, c);
  const out: string[] = [`<path d="${p.trazos.join("")}" fill="none" stroke="${c.linea}" stroke-width="1.2"/>`];
  for (const b of p.cajas) {
    const sel = o.seleccion === b.n.id, res = o.resaltadas?.has(b.n.id);
    const t = o.ind.tramo.get(b.n.id);
    const fuera = !!t && t.linea > 0 && (t.linea < o.cfg.tramo[0] || t.linea > o.cfg.tramo[1]);
    out.push(`<g data-id="${b.n.id}" style="cursor:pointer">`);
    out.push(`<title>${esc(b.n.nombre)}</title>`);
    const mc = o.marcas?.[b.n.id];
    out.push(`<rect x="${b.x}" y="${b.y}" width="${W}" height="${H}" rx="6" fill="${res ? c.resalte : c.caja}" stroke="${sel ? c.acento : mc ? mc.color : c.borde}" stroke-width="${sel ? 2.5 : mc ? 2 : 1}"${b.n.activa ? "" : ' stroke-dasharray="4 3"'}/>`);
    out.push(`<rect x="${b.x}" y="${b.y + 6}" width="4" height="${H - 12}" rx="2" fill="${color(b.n.tipo)}"/>`);
    const tipo = (b.n.tipo && o.nombreTipo.get(b.n.tipo)) || b.n.tipo || "Sin tipo";
    out.push(`<text x="${b.x + 12}" y="${b.y + 15}" font-size="9.5" fill="${c.suave}">${esc(tipo + (b.n.activa ? "" : " · inactiva"))}</text>`);
    if (o.marcarTramo !== false && t && t.linea > 0) {
      out.push(`<text x="${b.x + W - 8}" y="${b.y + 15}" font-size="9.5" text-anchor="end" fill="${fuera ? c.alerta : c.suave}" font-weight="${fuera ? 700 : 400}">${t.linea} rep.${fuera ? " !" : ""}</text>`);
    }
    b.lineas.forEach((l, i) => out.push(`<text x="${b.x + 12}" y="${b.y + 30 + i * 13}" font-size="11" font-weight="600" fill="${c.texto}">${esc(l)}</text>`));
    if (mc) {
      const aw = 10 + mc.etiqueta.length * 5.6;
      out.push(`<rect x="${b.x + W - aw - 6}" y="${b.y - 8}" width="${aw}" height="15" rx="7.5" fill="${mc.color}"/><text x="${b.x + W - 6 - aw / 2}" y="${b.y + 3}" font-size="9" font-weight="700" text-anchor="middle" fill="${mc.texto ?? "#fff"}">${esc(mc.etiqueta)}</text>`);
    }
    out.push(`</g>`);
    if (b.hijos > 0) {
      const cx = b.x + W / 2, cy = b.y + H;
      const etiqueta = b.abierta ? "−" : `+${b.hijos}`;
      const ancho = b.abierta ? 18 : 12 + etiqueta.length * 6;
      out.push(`<g data-plegar="${b.n.id}" style="cursor:pointer"><title>${b.abierta ? "Plegar" : `Desplegar (${b.hijos} dependientes directos)`}</title><rect x="${cx - ancho / 2}" y="${cy - 8}" width="${ancho}" height="16" rx="8" fill="${c.caja}" stroke="${c.linea}"/><text x="${cx}" y="${cy + 4}" font-size="10" text-anchor="middle" fill="${c.texto}">${etiqueta}</text></g>`);
    }
  }
  return out.join("");
}

/** SVG completo para descargar: fondo, título, leyenda de tipos y pie con la fuente. */
export function svgCompleto(p: Plano, o: Parameters<typeof dibujar>[1] & { titulo: string; pie: string }) {
  const M = 32, cab = 56, leyH = 28;
  const usados = o.tipos.filter((t) => p.cajas.some((b) => b.n.tipo === t));
  const ancho = Math.max(p.w + M * 2, 640), alto = p.h + M * 2 + cab + leyH + 24;
  const color = colorTipo(o.tipos, o.colores);
  let lx = M;
  const leyenda = usados.map((t) => { const s = `<rect x="${lx}" y="${M + cab - 22}" width="10" height="10" rx="2" fill="${color(t)}"/><text x="${lx + 15}" y="${M + cab - 13}" font-size="11" fill="${o.colores.suave}">${esc(o.nombreTipo.get(t) ?? t)}</text>`; lx += 30 + (o.nombreTipo.get(t) ?? t).length * 6.2; return s; }).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${ancho}" height="${alto}" viewBox="0 0 ${ancho} ${alto}" font-family="Helvetica, Arial, sans-serif">`
    + `<rect width="100%" height="100%" fill="${o.colores.fondo}"/>`
    + `<text x="${M}" y="${M + 4}" font-size="18" font-weight="700" fill="${o.colores.texto}">${esc(o.titulo)}</text>${leyenda}`
    + `<g transform="translate(${M + (ancho - M * 2 - p.w) / 2} ${M + cab + 8})">${dibujar(p, o)}</g>`
    + `<text x="${M}" y="${alto - 14}" font-size="10" fill="${o.colores.suave}">${esc(o.pie)}</text></svg>`;
}
