// Escenarios de estructura (F4): comparación por `ref` y tablero de métricas. Sin dependencias de servidor.
import { indicadores, normalizar, type ConfigEstructura, type MarcaCaja, type NodoOrg } from "./organigrama";

export const ESTADOS_ESCENARIO: Record<string, { label: string; tono: string }> = {
  borrador: { label: "Borrador", tono: "muted" },
  en_revision: { label: "En revisión", tono: "info" },
  congelado: { label: "Congelado", tono: "ok" },
  descartado: { label: "Descartado", tono: "bad" },
};

export const ACCIONES_CAMBIO: Record<string, string> = {
  crea: "Crea", renombra: "Renombra", cambia_tipo: "Cambia el tipo", mueve: "Mueve", fusiona: "Fusiona", elimina: "Elimina",
};

/** Unidad de una estructura para comparar: `ref` es la identidad entre escenarios y `padre_ref` la de su superior. */
export type UnidadRef = { ref: string; id: string; nombre: string; codigo: string | null; tipo: string | null; padre_ref: string | null; activa: boolean };
export type Fusion = { origen_ref: string; destino_ref: string; nota: string | null };

export type Diferencia =
  | { tipo: "nueva"; b: UnidadRef }
  | { tipo: "eliminada"; a: UnidadRef }
  | { tipo: "fusionada"; a: UnidadRef; destino: UnidadRef | null }
  | { tipo: "movida"; a: UnidadRef; b: UnidadRef }
  | { tipo: "renombrada"; a: UnidadRef; b: UnidadRef }
  | { tipo: "cambia_tipo"; a: UnidadRef; b: UnidadRef };

export const MARCAS: Record<"nueva" | "movida" | "renombrada" | "absorbe" | "cambia_tipo", MarcaCaja> = {
  nueva: { etiqueta: "Nueva", color: "#00b894", texto: "#0b2a22" },
  movida: { etiqueta: "Movida", color: "#f2a600", texto: "#2b1d00" },
  renombrada: { etiqueta: "Renombrada", color: "#257de0" },
  absorbe: { etiqueta: "Absorbe", color: "#6a4ce2" },
  cambia_tipo: { etiqueta: "Cambia de tipo", color: "#ee7fac", texto: "#3a0d20" },
};

/** Diferencias de B respecto de A. Las fusiones vienen del registro de cambios (B y los escenarios de los que se copió). */
export function comparar(A: UnidadRef[], B: UnidadRef[], fusiones: Fusion[]): Diferencia[] {
  const a = new Map(A.map((u) => [u.ref, u])), b = new Map(B.map((u) => [u.ref, u]));
  const fus = new Map(fusiones.map((f) => [f.origen_ref, f]));
  const out: Diferencia[] = [];
  for (const u of B) if (!a.has(u.ref)) out.push({ tipo: "nueva", b: u });
  for (const u of A) {
    const x = b.get(u.ref);
    if (!x) {
      // seguir la cadena de fusiones hasta una unidad que exista en B
      let f = fus.get(u.ref), n = 0;
      while (f && !b.has(f.destino_ref) && n < 20) { f = fus.get(f.destino_ref); n++; }
      out.push(f ? { tipo: "fusionada", a: u, destino: b.get(f.destino_ref) ?? null } : { tipo: "eliminada", a: u });
      continue;
    }
    if (normalizar(u.nombre) !== normalizar(x.nombre) || (u.codigo ?? "") !== (x.codigo ?? "")) out.push({ tipo: "renombrada", a: u, b: x });
    if ((u.padre_ref ?? null) !== (x.padre_ref ?? null)) out.push({ tipo: "movida", a: u, b: x });
    if ((u.tipo ?? null) !== (x.tipo ?? null)) out.push({ tipo: "cambia_tipo", a: u, b: x });
  }
  return out;
}

/** Marcas para dibujar B: por id de la unidad en B (la de mayor peso gana: nueva > absorbe > movida > renombrada > tipo). */
export function marcasDe(difs: Diferencia[], B: UnidadRef[]) {
  const id = new Map(B.map((u) => [u.ref, u.id]));
  const m: Record<string, MarcaCaja> = {};
  const absorbe = new Map<string, number>();
  for (const d of difs) if (d.tipo === "fusionada" && d.destino) absorbe.set(d.destino.id, (absorbe.get(d.destino.id) ?? 0) + 1);
  const poner = (k: string | undefined, v: MarcaCaja) => { if (k && !m[k]) m[k] = v; };
  for (const d of difs) if (d.tipo === "nueva") poner(d.b.id, MARCAS.nueva);
  for (const [k, n] of absorbe) poner(k, { ...MARCAS.absorbe, etiqueta: `Absorbe ${n}` });
  for (const d of difs) if (d.tipo === "movida") poner(id.get(d.b.ref), MARCAS.movida);
  for (const d of difs) if (d.tipo === "renombrada") poner(id.get(d.b.ref), MARCAS.renombrada);
  for (const d of difs) if (d.tipo === "cambia_tipo") poner(id.get(d.b.ref), MARCAS.cambia_tipo);
  return m;
}

export type Metricas = {
  unidades: number; niveles: number; dentro: number; bajo: number; alto: number; conTramo: number;
  sinTipo: number; fueraCatalogo: number; tramoMax: { nombre: string; n: number } | null;
};

/** Tablero de un escenario: tamaño, profundidad, tramo de control contra la banda y tipos fuera del catálogo. */
export function metricas(nodos: NodoOrg[], cfg: ConfigEstructura, catalogo: Set<string>): Metricas {
  const activos = nodos.filter((n) => n.activa);
  const ind = indicadores(activos, cfg);
  const conTramo = ind.histograma.reduce((a, h) => a + h.ids.length, 0);
  let tramoMax: Metricas["tramoMax"] = null;
  for (const n of activos) { const t = ind.tramo.get(n.id)?.linea ?? 0; if (!tramoMax || t > tramoMax.n) tramoMax = { nombre: n.nombre, n: t }; }
  // profundidad total del árbol (la raíz es el nivel 1)
  const porId = new Map(activos.map((n) => [n.id, n]));
  let niveles = 0;
  for (const n of activos) {
    let d = 1, cur = n.padre_id ? porId.get(n.padre_id) : undefined;
    while (cur && d < 60) { d++; cur = cur.padre_id ? porId.get(cur.padre_id) : undefined; }
    niveles = Math.max(niveles, d);
  }
  return {
    unidades: activos.length, niveles, conTramo, bajo: ind.bajo.length, alto: ind.alto.length, dentro: conTramo - ind.bajo.length - ind.alto.length,
    sinTipo: activos.filter((n) => !n.tipo).length, fueraCatalogo: activos.filter((n) => n.tipo && !catalogo.has(n.tipo)).length, tramoMax,
  };
}

/** Marcas del lado «antes» al poner dos organigramas lado a lado: lo que sale, se fusiona o se mueve. */
export const MARCAS_ANTES: Record<"sale" | "fusiona" | "mueve", MarcaCaja> = {
  sale: { etiqueta: "Sale", color: "#ec4647" },
  fusiona: { etiqueta: "Se fusiona", color: "#6a4ce2" },
  mueve: { etiqueta: "Se mueve", color: "#f2a600", texto: "#2b1d00" },
};

export function marcasAntes(difs: Diferencia[]) {
  const m: Record<string, MarcaCaja> = {};
  for (const d of difs) {
    if (d.tipo === "eliminada") m[d.a.id] = MARCAS_ANTES.sale;
    else if (d.tipo === "fusionada") m[d.a.id] = MARCAS_ANTES.fusiona;
    else if (d.tipo === "movida") m[d.a.id] = MARCAS_ANTES.mueve;
  }
  return m;
}
