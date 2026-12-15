import type { SupabaseClient } from "@supabase/supabase-js";
import { aNumero, filaEncabezado, textoCelda, type Celda, type Hoja } from "@/lib/tabla";
import { llaveUnidad, normalizar, parecidoLlaves, resolutorUnidades, unidadDeCargo } from "@/lib/unidades";
import { llaveProceso } from "@/lib/procesos";
import { hojasDe } from "@/lib/importar-tablas";
import { ENTIDADES, UNIDADES_SEPARADOR, type ConfigRegistros, type Entidad, type HojaR, type VistaR } from "@/lib/registros-campos";

export * from "@/lib/registros-campos";

/**
 * Registros de gestión (indicadores, cartera, demanda, normativa, estudios de carga, referentes, condicionantes):
 * un solo lector para todas las entidades. Una tabla se lee con el mapeo que decide el consultor; un documento
 * que no es tabla se pega como lista. Unidades y procesos se cruzan con el catálogo y el mapa que manda;
 * lo que no se reconoce va a la bandeja de Unidades. Volver a importar una fuente reemplaza sus filas.
 */

const limpio = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
const TOTAL = /^(sub)?total(es)?( general)?:?$|^suma:?$/i;

export type Registro = {
  fila: number | null; codigo: string | null; nombre: string; tipo: string | null; estado: string | null; nivel: string | null;
  fecha: string | null; fecha_fin: string | null; anio: number | null; cantidad: number; valor: number | null; valor_texto: string | null;
  unidad_texto: string | null; unidad_id: string | null; unidades: { rol: string; texto: string; unidad_id: string | null }[];
  proceso_texto: string | null; proceso_id: string | null; datos: Record<string, unknown>;
};

// ── Lectura de celdas ─────────────────────────────────────────────────────────────────────────

export function fechaDe(v: Celda): string | null {
  if (v === null) return null;
  if (typeof v === "number") { // número de serie de Excel
    if (v < 20000 || v > 80000) return null;
    return new Date(Date.UTC(1899, 11, 30) + v * 86_400_000).toISOString().slice(0, 10);
  }
  const t = v.trim();
  let m = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(t);
  if (m) { const a = m[3].length === 2 ? `20${m[3]}` : m[3]; return `${a}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`; }
  return null;
}
const anioDe = (v: Celda) => { const n = typeof v === "number" ? v : Number(/\b(19|20|21)\d{2}\b/.exec(String(v ?? ""))?.[0] ?? NaN); return Number.isInteger(n) && n >= 1900 && n <= 2200 ? n : null; };
export const partesUnidades = (t: string) => t.split(UNIDADES_SEPARADOR).map((x) => limpio(x).replace(/^[-–:,.]+\s*/, "")).filter((x) => x.length >= 3);

// ── Paso 1: hojas y sugerencia de mapeo ────────────────────────────────────────────────────────

export function hojasRegistros(entidad: Entidad, hojas: Hoja[], filaFija: number | null): HojaR[] {
  const def = ENTIDADES[entidad];
  const porColumna = def.campos.find((c) => c.tipo === "por_columna");
  return hojas.map((h) => {
    const e = filaFija ? Math.max(0, filaFija - 1) : filaEncabezado(h.filas);
    const cab = h.filas[e] ?? [];
    const datos = h.filas.slice(e + 1).filter((f) => f.some((v) => v !== null));
    const ancho = Math.max(cab.length, ...datos.slice(0, 300).map((f) => f.length), 0);
    const usados = new Set<string>();
    const columnas: HojaR["columnas"] = [];
    for (let i = 0; i < ancho; i++) {
      const vals = datos.map((f) => f[i] ?? null).filter((v) => v !== null);
      const encabezado = limpio(textoCelda(cab[i] ?? null));
      if (!encabezado && !vals.length) continue;
      const n = normalizar(encabezado);
      const numericas = vals.length > 0 && vals.filter((v) => typeof v === "number").length >= vals.length * 0.8;
      let sugerido = "";
      for (const c of def.campos) {
        if (!c.patron || (usados.has(c.clave) && c.tipo !== "unidad")) continue;
        if (numericas && ["texto", "unidad", "unidades", "proceso"].includes(c.tipo) && c.destino !== "codigo") continue;
        if (new RegExp(c.patron).test(n)) { sugerido = c.clave; break; }
      }
      // Tabla dinámica: columnas numéricas cuyo encabezado no es un campo conocido son cantidades por estado.
      const correlativo = vals.every((v, k) => Number(textoCelda(v)) === k + 1); // 1, 2, 3…: número de fila
      if (!sugerido && porColumna && /\p{L}{2}/u.test(encabezado) && !/^(n|no|nro|num|numero|item)$/.test(n) && numericas && !correlativo && !TOTAL.test(encabezado)) sugerido = porColumna.clave;
      if (sugerido) usados.add(sugerido);
      if (!vals.length) sugerido = "";
      columnas.push({ indice: i, encabezado, muestra: [...new Set(vals.slice(0, 40).map((v) => limpio(textoCelda(v))))].slice(0, 3), sugerido });
    }
    return { nombre: h.nombre, oculta: h.oculta, filaEncabezado: e + 1, filas: datos.length, columnas };
  });
}

// ── Paso 2: filas → registros ──────────────────────────────────────────────────────────────────

type Crudo = { fila: number | null; vacioAntes: boolean; valores: Map<string, Celda[]>; porColumna: { estado: string; cantidad: number }[] };

function nuevo(fila: number | null): Registro {
  return { fila, codigo: null, nombre: "", tipo: null, estado: null, nivel: null, fecha: null, fecha_fin: null, anio: null, cantidad: 1, valor: null, valor_texto: null, unidad_texto: null, unidad_id: null, unidades: [], proceso_texto: null, proceso_id: null, datos: {} };
}

/** Pasa los valores crudos de una fila a un registro según los campos de la entidad. */
function armar(entidad: Entidad, c: Crudo, errores: VistaR["errores"]): Registro {
  const def = ENTIDADES[entidad];
  const r = nuevo(c.fila);
  for (const campo of def.campos) {
    const vs = c.valores.get(campo.clave);
    if (!vs?.length || campo.tipo === "por_columna") continue;
    const textos = vs.map((v) => limpio(textoCelda(v))).filter(Boolean);
    if (!textos.length) continue;
    const t = textos[textos.length - 1];
    let v: unknown = t;
    if (campo.tipo === "numero") {
      const n = aNumero(vs[vs.length - 1]);
      if (n === null || Number.isNaN(n)) { errores.push({ fila: c.fila, campo: campo.nombre, valor: t }); v = null; } else v = n;
      if (campo.destino === "valor") { r.valor_texto = t; if (/%\s*$/.test(t)) r.datos.porcentaje = true; }
    } else if (campo.tipo === "fecha") {
      v = fechaDe(vs[vs.length - 1]);
      if (!v) r.datos[`${campo.clave}_texto`] = t; // «En replanificación»: se conserva como dato
    } else if (campo.tipo === "anio") v = anioDe(vs[vs.length - 1]);
    else if (campo.tipo === "unidad") {
      r.unidad_texto = t;
      if (textos.length > 1) r.datos.ruta_unidad = textos;
      continue;
    } else if (campo.tipo === "unidades") {
      for (const x of vs.map((v) => textoCelda(v)).flatMap(partesUnidades)) r.unidades.push({ rol: campo.rol ?? "participa", texto: x, unidad_id: null });
      continue;
    } else if (campo.tipo === "proceso") { r.proceso_texto = t; continue; }
    if (v === null || v === undefined) continue;
    if (campo.destino.startsWith("datos.")) r.datos[campo.destino.slice(6)] = v;
    else (r as unknown as Record<string, unknown>)[campo.destino] = v;
  }
  if (!r.nombre) r.nombre = r.proceso_texto ?? r.codigo ?? r.unidad_texto ?? r.unidades[0]?.texto ?? "(sin nombre)";
  if (typeof r.cantidad !== "number" || Number.isNaN(r.cantidad)) r.cantidad = 1;
  return r;
}

const totalFila = (c: Crudo, cant: (c: Crudo) => number) => (c.porColumna.length ? c.porColumna.reduce((a, b) => a + b.cantidad, 0) : cant(c));

/**
 * Filas de subtotal por números: una fila cuyo total es exactamente la suma de las que la siguen (que a su vez pueden
 * ser subtotales). Entre las formas de cubrirla se prefiere la que abarca más filas. Un renglón vacío cierra el grupo.
 */
export function subtotales(tot: number[], vacio: boolean[]) {
  const n = tot.length;
  const eq = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  const memo = new Map<string, Set<number>>();
  const memoH = new Map<number, Set<number>>();
  let pasos = 0;
  // Índices «fin» posibles tales que las filas k..fin-1 suman t (cada una como dato o como subtotal de las siguientes).
  const fines = (k: number, t: number, inicio: number): Set<number> => {
    if (eq(t, 0)) return new Set([k]);
    if (k >= n || (k > inicio && vacio[k]) || tot[k] > t + 1e-6 || ++pasos > 300_000) return new Set();
    const clave = `${k}|${t.toFixed(6)}|${inicio}`;
    const ya = memo.get(clave);
    if (ya) return ya;
    const out = new Set<number>(fines(k + 1, t - tot[k], inicio));
    for (const h of hijos(k)) for (const f of fines(h, t - tot[k], inicio)) out.add(f);
    memo.set(clave, out);
    return out;
  };
  const hijos = (i: number): Set<number> => {
    const ya = memoH.get(i);
    if (ya) return ya;
    memoH.set(i, new Set());
    const r = tot[i] > 0 && i + 1 < n && !vacio[i + 1] ? fines(i + 1, tot[i], i + 1) : new Set<number>();
    r.delete(i + 1);
    memoH.set(i, r);
    return r;
  };
  const es = new Array<boolean>(n).fill(false);
  const grupo = new Array<number>(n).fill(-1);
  // Reconstruye una cobertura de k..fin-1 que sume t, prefiriendo subtotales.
  const marcar = (k: number, t: number, fin: number, inicio: number, padre: number) => {
    while (k < fin) {
      grupo[k] = padre;
      const h = [...hijos(k)].sort((a, b) => b - a).find((x) => fines(x, t - tot[k], inicio).has(fin));
      if (h !== undefined) { es[k] = true; marcar(k + 1, tot[k], h, k + 1, k); t -= tot[k]; k = h; }
      else { t -= tot[k]; k++; }
    }
  };
  let i = 0;
  while (i < n) {
    const hs = [...hijos(i)];
    if (!hs.length) { i++; continue; }
    const fin = Math.max(...hs);
    es[i] = true;
    marcar(i + 1, tot[i], fin, i + 1, i);
    i = fin;
  }
  return { es, grupo };
}

/**
 * Filas de subtotal por la estructura: la fila de una unidad resume a las de sus dependientes que la siguen.
 * Cuando una de las dos no está en el catálogo, decide el número: es dependiente si cabe en lo que le queda al de arriba.
 * Un renglón vacío empieza otro grupo. Lo que el subtotal tiene «propio» (su total menos sus dependientes) es dato suyo.
 */
export function subtotalesPorUnidad(unidades: (string | null)[], tot: number[], vacio: boolean[], esAncestro: (a: string, b: string) => boolean, padreDe: (u: string) => string | null) {
  const n = unidades.length;
  const es = new Array<boolean>(n).fill(false);
  const grupo = new Array<number>(n).fill(-1);
  const pila: { i: number; u: string | null; queda: number }[] = [];
  const cabe = (k: number, v: number) => v > 0 && pila[k].queda >= v - 1e-6;
  for (let i = 0; i < n; i++) {
    if (vacio[i]) pila.length = 0;
    const u = unidades[i], v = tot[i];
    let k = -1;
    if (u) {
      let a = -1;
      for (let x = pila.length - 1; x >= 0; x--) if (pila[x].u && esAncestro(pila[x].u!, u)) { a = x; break; }
      if (a >= 0 && padreDe(u) === pila[a].u) k = a; // dependiente directo de una fila conocida
      else {
        // una fila desconocida entre medio puede ser el eslabón que falta (p. ej. una VP que no está en el catálogo)
        for (let x = pila.length - 1; x > a; x--) if (!pila[x].u && cabe(x, v)) { k = x; break; }
        if (k < 0) k = a;
      }
    } else for (let x = pila.length - 1; x >= 0; x--) if (cabe(x, v)) { k = x; break; }
    pila.length = k + 1;
    if (k >= 0) { grupo[i] = pila[k].i; es[pila[k].i] = true; pila[k].queda -= v; }
    pila.push({ i, u, queda: v });
  }
  return { es, grupo };
}

export type Leido = { registros: Registro[]; saltadas: number; subtotales: number; control: number | null; errores: VistaR["errores"] };

export type Jerarquia = { unidad: (t: string) => string | null; esAncestro: (a: string, b: string) => boolean; padreDe: (u: string) => string | null };

export function leerTablaRegistros(entidad: Entidad, h: Hoja, cfg: ConfigRegistros, jerarquia?: Jerarquia): Leido {
  const def = ENTIDADES[entidad];
  const e = cfg.fila_encabezado ? cfg.fila_encabezado - 1 : filaEncabezado(h.filas);
  const cab = h.filas[e] ?? [];
  const porClave = new Map(def.campos.map((c) => [c.clave, c]));
  const cols = cfg.columnas.filter((c) => c.campo && porClave.has(c.campo));
  const errores: VistaR["errores"] = [];
  const crudos: Crudo[] = [];
  const arriba = new Map<string, Celda>();
  const hereda = (clave: string) => { const c = porClave.get(clave)!; return cfg.rellenar && c.tipo !== "por_columna" && c.tipo !== "numero" && !["nombre", "codigo"].includes(c.destino); };
  let saltadas = 0, control: number | null = null, vacio = false;
  const cantDe = (c: Crudo) => { const v = c.valores.get("cantidad")?.at(-1); const n = v === undefined ? null : aNumero(v); return n !== null && !Number.isNaN(n) ? n : 1; };
  for (let r = e + 1; r < h.filas.length; r++) {
    const f = h.filas[r] ?? [];
    if (!f.some((v) => v !== null && limpio(textoCelda(v)))) { vacio = true; continue; }
    const c: Crudo = { fila: r + 1, vacioAntes: vacio, valores: new Map(), porColumna: [] };
    vacio = false;
    for (const col of cols) {
      const campo = porClave.get(col.campo)!;
      let v = f[col.indice] ?? null;
      if (campo.tipo === "por_columna") {
        const enc = limpio(textoCelda(cab[col.indice] ?? null)) || `Columna ${col.indice + 1}`;
        const n = aNumero(v);
        if (n !== null && !Number.isNaN(n) && n !== 0) c.porColumna.push({ estado: enc, cantidad: n });
        continue;
      }
      if ((v === null || !limpio(textoCelda(v))) && hereda(col.campo)) v = arriba.get(`${col.campo}:${col.indice}`) ?? null;
      else if (v !== null) arriba.set(`${col.campo}:${col.indice}`, v);
      if (v === null || !limpio(textoCelda(v))) continue;
      c.valores.set(col.campo, [...(c.valores.get(col.campo) ?? []), v]);
    }
    const textos = f.map((v) => limpio(textoCelda(v ?? null))).filter(Boolean);
    if (textos.some((t) => TOTAL.test(t))) {
      control = (control ?? 0) + totalFila(c, cantDe); saltadas++;
      // Un «total general» cierra la tabla: lo que venga debajo es otro cuadro (se lee aparte, con su fila de encabezados).
      if (textos.some((t) => /^total(es)? general:?$/i.test(t))) { saltadas += h.filas.slice(r + 1).filter((x) => (x ?? []).some((v) => v !== null && limpio(textoCelda(v)))).length; break; }
      continue;
    }
    if (!c.valores.size && !c.porColumna.length) { saltadas++; continue; }
    crudos.push(c);
  }
  for (const [k, v] of Object.entries(cfg.fijos ?? {})) if (porClave.has(k) && v.trim()) for (const c of crudos) if (!c.valores.has(k)) c.valores.set(k, [v.trim()]);

  let marcas = { es: crudos.map(() => false), grupo: crudos.map(() => -1) };
  // Con una columna de unidad y el catálogo a mano, manda la estructura; si no, los números.
  const campoUnidad = def.campos.find((c) => c.tipo === "unidad" && cols.some((x) => x.campo === c.clave));
  const porUnidad = !!(cfg.subtotales && jerarquia && campoUnidad);
  if (porUnidad) {
    const ids = crudos.map((c) => { const t = c.valores.get(campoUnidad!.clave)?.map((v) => limpio(textoCelda(v))).filter(Boolean) ?? []; for (let k = t.length - 1; k >= 0; k--) { const id = jerarquia!.unidad(t[k]); if (id) return id; } return null; });
    marcas = subtotalesPorUnidad(ids, crudos.map((c) => totalFila(c, cantDe)), crudos.map((c) => c.vacioAntes), jerarquia!.esAncestro, jerarquia!.padreDe);
  } else if (cfg.subtotales) marcas = subtotales(crudos.map((c) => totalFila(c, cantDe)), crudos.map((c) => c.vacioAntes));
  // Por unidad, el subtotal conserva lo propio: su valor menos el de sus dependientes directos (por estado si es tabla dinámica).
  const propio = crudos.map((c) => ({ cantidad: cantDe(c), porColumna: new Map(c.porColumna.map((p) => [p.estado, p.cantidad])) }));
  if (porUnidad) crudos.forEach((c, i) => {
    const g = marcas.grupo[i];
    if (g < 0) return;
    propio[g].cantidad -= cantDe(c);
    for (const p of c.porColumna) propio[g].porColumna.set(p.estado, (propio[g].porColumna.get(p.estado) ?? 0) - p.cantidad);
  });
  const registros: Registro[] = [];
  crudos.forEach((c, i) => {
    let filas = c.porColumna.length ? c.porColumna : null;
    let cantidad = cantDe(c);
    if (marcas.es[i]) {
      if (!porUnidad) return;
      filas = c.porColumna.length ? [...propio[i].porColumna].map(([estado, cant]) => ({ estado, cantidad: cant })) : null;
      cantidad = propio[i].cantidad;
      const negativos = filas ? filas.filter((f) => f.cantidad < -1e-6) : cantidad < -1e-6 ? [{ estado: "", cantidad }] : [];
      for (const x of negativos) errores.push({ fila: c.fila, campo: "Subtotal", valor: `sus dependientes suman ${-x.cantidad} más que su total${x.estado ? ` en «${x.estado}»` : ""}` });
      filas = filas?.filter((f) => f.cantidad > 1e-6) ?? null;
      if (filas ? !filas.length : cantidad <= 1e-6) return;
    }
    const base = armar(entidad, c, errores);
    base.cantidad = cantidad;
    if (marcas.es[i]) base.datos.propio = true;
    if (marcas.grupo[i] >= 0) { const g = armar(entidad, crudos[marcas.grupo[i]], []); base.datos.grupo = g.nombre; }
    if (filas) for (const p of filas) registros.push({ ...base, unidades: [...base.unidades], datos: { ...base.datos }, estado: p.estado, cantidad: p.cantidad });
    else registros.push(base);
  });
  return { registros, saltadas, subtotales: marcas.es.filter(Boolean).length, control, errores };
}

/** Lista pegada: una línea por registro, con los campos en el orden de la entidad separados por «|». */
export function leerListaRegistros(entidad: Entidad, texto: string): Leido {
  const def = ENTIDADES[entidad];
  const porClave = new Map(def.campos.map((c) => [c.clave, c]));
  const errores: VistaR["errores"] = [];
  const registros: Registro[] = [];
  let saltadas = 0;
  texto.split(/\r?\n/).forEach((l, i) => {
    const linea = l.trim();
    if (!linea || linea.startsWith("#")) return;
    const partes = linea.split("|").map((x) => x.trim());
    const c: Crudo = { fila: i + 1, vacioAntes: false, valores: new Map(), porColumna: [] };
    def.lista.forEach((clave, j) => {
      const v = partes[j];
      if (!v || v === "—" || v === "-" || !porClave.has(clave)) return;
      c.valores.set(clave, porClave.get(clave)!.tipo === "unidad" ? v.split(">").map((x) => x.trim()).filter(Boolean) : [v]);
    });
    if (!c.valores.size) { saltadas++; return; }
    registros.push(armar(entidad, c, errores));
  });
  return { registros, saltadas, subtotales: 0, control: null, errores };
}

// ── Cruce con unidades y procesos ──────────────────────────────────────────────────────────────

export async function resolutorRegistros(s: SupabaseClient, proyectoId: string) {
  const org = s.schema("org"), pr = s.schema("procesos");
  const [{ data: us }, { data: als }, { data: fm }] = await Promise.all([
    org.from("unidad").select("id, nombre, activa, padre_id").eq("proyecto_id", proyectoId),
    org.from("alias").select("unidad_id, texto").eq("proyecto_id", proyectoId),
    pr.from("fuente").select("id").eq("proyecto_id", proyectoId).eq("manda", true).maybeSingle(),
  ]);
  const ps: { id: string; padre_id: string | null; llave: string; nivel: number }[] = [];
  if (fm) for (let desde = 0; desde < 20_000; desde += 1000) {
    const { data } = await pr.from("proceso").select("id, padre_id, llave, nivel").eq("fuente_id", fm.id).order("id").range(desde, desde + 999);
    ps.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const r = resolutorUnidades(us ?? [], als ?? []);
  const porId = new Map(ps.map((p) => [p.id, p]));
  const porLlave = new Map<string, typeof ps>();
  for (const p of ps) porLlave.set(p.llave, [...(porLlave.get(p.llave) ?? []), p]);
  const unidad = (t: string) => r.exacta(t) ?? (unidadDeCargo(t) ? r.exacta(unidadDeCargo(t)!) : null);
  const padre = new Map((us ?? []).map((u) => [u.id as string, (u.padre_id as string | null) ?? null]));
  const esAncestro = (a: string, b: string) => { let x = padre.get(b) ?? null, n = 0; while (x && n++ < 30) { if (x === a) return true; x = padre.get(x) ?? null; } return false; };
  return {
    r,
    unidad,
    esAncestro,
    padreDe: (u: string) => padre.get(u) ?? null,
    /** De lo más específico a lo más general. */
    ruta(textos: string[]) { for (let i = textos.length - 1; i >= 0; i--) { const id = unidad(textos[i]); if (id) return id; } return null; },
    proceso(t: string, grupo?: string | null) {
      const k = llaveProceso(t);
      let cand = porLlave.get(k) ?? [];
      if (!cand.length) {
        let mejor: (typeof ps)[number] | null = null, p = 0;
        for (const x of ps) { const q = Math.min(parecidoLlaves(k, x.llave), parecidoLlaves(x.llave, k)); if (q >= 0.85 && q > p) { mejor = x; p = q; } }
        cand = mejor ? [mejor] : [];
      }
      if (cand.length > 1 && grupo) { const g = llaveProceso(grupo); const c = cand.find((x) => x.padre_id && porId.get(x.padre_id)?.llave === g); if (c) return c.id; }
      return cand.sort((a, b) => b.nivel - a.nivel)[0]?.id ?? null;
    },
  };
}
type Resolutor = Awaited<ReturnType<typeof resolutorRegistros>>;

export function resolver(reg: Pick<Registro, "unidad_texto" | "unidades" | "proceso_texto" | "datos"> & { unidad_id?: string | null }, R: Resolutor) {
  const ruta = Array.isArray(reg.datos.ruta_unidad) ? (reg.datos.ruta_unidad as string[]) : reg.unidad_texto ? [reg.unidad_texto] : [];
  return {
    unidad_id: ruta.length ? R.ruta(ruta) : null,
    unidades: reg.unidades.map((u) => ({ ...u, unidad_id: R.unidad(u.texto) })),
    proceso_id: reg.proceso_texto ? R.proceso(reg.proceso_texto, (reg.datos.grupo as string | undefined) ?? null) : null,
  };
}

/** Vuelve a cruzar los registros de una entidad con Unidades y Procesos, y deja lo desconocido en la bandeja. */
export async function cruzarRegistros(s: SupabaseClient, proyectoId: string, entidad: Entidad) {
  const g = s.schema("gestion");
  const R = await resolutorRegistros(s, proyectoId);
  type Fila = { id: string; unidad_texto: string | null; unidad_id: string | null; unidad_fijada: boolean; unidades: Registro["unidades"]; proceso_texto: string | null; proceso_id: string | null; datos: Record<string, unknown> };
  const filas: Fila[] = [];
  for (let desde = 0; desde < 50_000; desde += 1000) {
    const { data } = await g.from("registro").select("id, unidad_texto, unidad_id, unidad_fijada, unidades, proceso_texto, proceso_id, datos").eq("proyecto_id", proyectoId).eq("entidad", entidad).order("id").range(desde, desde + 999);
    filas.push(...((data ?? []) as Fila[]));
    if ((data ?? []).length < 1000) break;
  }
  const sinRec = new Map<string, { texto: string; veces: number }>();
  const anotar = (t: string) => { const k = normalizar(t); sinRec.set(k, { texto: sinRec.get(k)?.texto ?? t, veces: (sinRec.get(k)?.veces ?? 0) + 1 }); };
  let conUnidad = 0, conTexto = 0, conProceso = 0, actualizados = 0;
  const cambios: Record<string, unknown>[] = [];
  for (const f of filas) {
    const x = resolver(f, R);
    const unidad_id = f.unidad_fijada ? f.unidad_id : x.unidad_id;
    if (f.unidad_texto && !unidad_id) anotar(f.unidad_texto);
    for (const u of x.unidades) if (!u.unidad_id) anotar(u.texto);
    // Una fila cuenta como reconocida si tiene alguna unidad (la principal o una con rol) en la estructura.
    if (f.unidad_texto || x.unidades.length) { conTexto++; if (unidad_id || x.unidades.some((u) => u.unidad_id)) conUnidad++; }
    if (x.proceso_id) conProceso++;
    const cambia = unidad_id !== f.unidad_id || x.proceso_id !== f.proceso_id || JSON.stringify(x.unidades) !== JSON.stringify(f.unidades);
    if (cambia) cambios.push({ id: f.id, unidad_id, unidades: x.unidades, proceso_id: x.proceso_id });
  }
  for (const c of cambios) { await g.from("registro").update({ unidad_id: c.unidad_id, unidades: c.unidades, proceso_id: c.proceso_id }).eq("id", c.id as string); actualizados++; }
  await aBandeja(s, proyectoId, ENTIDADES[entidad].bandeja, sinRec, R.r);
  return { registros: filas.length, conUnidad, conTexto, conProceso, actualizados, sinReconocer: sinRec.size };
}

async function aBandeja(s: SupabaseClient, proyectoId: string, fuente: string, sinRec: Map<string, { texto: string; veces: number }>, r: ReturnType<typeof resolutorUnidades>) {
  const org = s.schema("org");
  const claves = [...sinRec.keys()];
  const { data: hay } = await org.from("alias_pendiente").select("id, normalizado, estado, fuente").eq("proyecto_id", proyectoId).in("normalizado", claves.length ? claves.slice(0, 500) : ["-"]);
  const existentes = new Map((hay ?? []).map((p) => [p.normalizado, p]));
  const nuevos: Record<string, unknown>[] = [];
  for (const [k, v] of sinRec) {
    const sug = r.sugerir(unidadDeCargo(v.texto) ?? v.texto);
    const p = existentes.get(k);
    if (!p) nuevos.push({ proyecto_id: proyectoId, texto: v.texto.slice(0, 300), fuente, veces: v.veces, sugerida_id: sug?.id ?? null });
    else if (p.estado === "pendiente" && p.fuente === fuente) await org.from("alias_pendiente").update({ veces: v.veces, sugerida_id: sug?.id ?? null }).eq("id", p.id);
  }
  if (nuevos.length) await org.from("alias_pendiente").insert(nuevos);
  const { data: viejos } = await org.from("alias_pendiente").select("id, normalizado").eq("proyecto_id", proyectoId).eq("estado", "pendiente").eq("fuente", fuente);
  const sobran = (viejos ?? []).filter((p) => !sinRec.has(p.normalizado)).map((p) => p.id);
  if (sobran.length) await org.from("alias_pendiente").delete().in("id", sobran);
}

// ── Vista previa y guardado ────────────────────────────────────────────────────────────────────

export function vistaRegistros(l: Leido, R: Resolutor): VistaR {
  const sinRec = new Map<string, { texto: string; veces: number }>();
  let reconocidas = 0, procR = 0, procN = 0;
  const muestra: VistaR["muestra"] = [];
  for (const reg of l.registros) {
    const x = resolver(reg, R);
    if (reg.unidad_texto) { if (x.unidad_id) reconocidas++; else { const k = normalizar(reg.unidad_texto); sinRec.set(k, { texto: reg.unidad_texto, veces: (sinRec.get(k)?.veces ?? 0) + 1 }); } }
    for (const u of x.unidades) { if (u.unidad_id) reconocidas++; else { const k = normalizar(u.texto); sinRec.set(k, { texto: u.texto, veces: (sinRec.get(k)?.veces ?? 0) + 1 }); } }
    if (reg.proceso_texto) { if (x.proceso_id) procR++; else procN++; }
    if (muestra.length < 12) {
      const det = Object.entries(reg.datos).filter(([k]) => !["ruta_unidad", "porcentaje"].includes(k)).map(([k, v]) => `${k}: ${v}`);
      if (reg.unidades.length) det.unshift(reg.unidades.map((u) => `${u.rol}: ${u.texto}`).join(" · "));
      if (reg.valor_texto) det.unshift(`valor: ${reg.valor_texto}`);
      if (reg.proceso_texto) det.unshift(`proceso: ${reg.proceso_texto}`);
      muestra.push({ fila: reg.fila, nombre: reg.nombre, codigo: reg.codigo, estado: reg.estado, cantidad: reg.cantidad, unidad: reg.unidad_texto, detalle: det.join(" · ").slice(0, 300) });
    }
  }
  return {
    registros: l.registros.length, cantidad: l.registros.reduce((a, r) => a + r.cantidad, 0), saltadas: l.saltadas, subtotales: l.subtotales, control: l.control,
    unidades: { reconocidas, sinReconocer: [...sinRec.values()].sort((a, b) => b.veces - a.veces).slice(0, 30) },
    procesos: { reconocidos: procR, sinReconocer: procN },
    muestra, errores: l.errores.slice(0, 30),
  };
}

export async function guardarRegistros(s: SupabaseClient, proyectoId: string, entidad: Entidad, fuenteId: string, l: Leido, R: Resolutor) {
  const g = s.schema("gestion");
  const { error: e1 } = await g.from("registro").delete().eq("fuente_id", fuenteId);
  if (e1) throw new Error(e1.message);
  const filas = l.registros.map((reg) => {
    const x = resolver(reg, R);
    return {
      proyecto_id: proyectoId, fuente_id: fuenteId, entidad, fila: reg.fila, codigo: reg.codigo?.slice(0, 200) ?? null, nombre: reg.nombre.slice(0, 600),
      tipo: reg.tipo, estado: reg.estado, nivel: reg.nivel, fecha: reg.fecha, fecha_fin: reg.fecha_fin, anio: reg.anio, cantidad: reg.cantidad,
      valor: reg.valor, valor_texto: reg.valor_texto, unidad_texto: reg.unidad_texto, unidad_id: x.unidad_id, unidades: x.unidades,
      proceso_texto: reg.proceso_texto, proceso_id: x.proceso_id, datos: reg.datos,
    };
  });
  for (let i = 0; i < filas.length; i += 500) {
    const { error } = await g.from("registro").insert(filas.slice(i, i + 500));
    if (error) throw new Error(error.message);
  }
  return filas.length;
}

export type EntradaR = { tipo: "tabla"; documentoId: string; cfg: ConfigRegistros } | { tipo: "lista"; texto: string };

export async function abrirTablaRegistros(s: SupabaseClient, proyectoId: string, entidad: Entidad, documentoId: string, filaFija: number | null) {
  const { doc, hojas } = await hojasDe(s, proyectoId, documentoId);
  return { documento: { id: doc.id, titulo: doc.titulo }, hojas: hojasRegistros(entidad, hojas, filaFija) };
}

export async function leerEntradaRegistros(s: SupabaseClient, proyectoId: string, entidad: Entidad, e: EntradaR, R: Resolutor): Promise<Leido> {
  if (e.tipo === "lista") return leerListaRegistros(entidad, e.texto);
  const { hojas } = await hojasDe(s, proyectoId, e.documentoId);
  const h = hojas.find((x) => x.nombre === e.cfg.hoja);
  if (!h) throw new Error("La hoja ya no está en el archivo.");
  return leerTablaRegistros(entidad, h, e.cfg, { unidad: R.unidad, esAncestro: R.esAncestro, padreDe: R.padreDe });
}

/** Llave para comparar códigos de documentos («CCR-ADM-0001» = «ccr adm 0001»). */
export const llaveCodigo = (t: string) => normalizar(t).replace(/\s+/g, "");
export { llaveUnidad };
