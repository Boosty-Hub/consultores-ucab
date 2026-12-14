import { supa } from "@/lib/supabase/server";

export type Unidad = {
  id: string; codigo: string | null; nombre: string; nombre_norm: string; tipo: string | null;
  padre_id: string | null; area_id: string | null; activa: boolean; fuente: string | null; orden: number;
};

/** Igual que org.normalizar(): minúsculas, sin tildes ni signos, espacios simples. */
export function normalizar(t: string) {
  return t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

export async function unidadesDe(proyectoId: string) {
  const s = await supa();
  const { data } = await s.schema("org").from("unidad")
    .select("id, codigo, nombre, nombre_norm, tipo, padre_id, area_id, activa, fuente, orden")
    .eq("proyecto_id", proyectoId).order("orden").order("nombre");
  return (data ?? []) as Unidad[];
}

/** Recorre el árbol en profundidad: cada unidad con su nivel de sangría. Las huérfanas de un ciclo roto quedan al final. */
export function arbol(unidades: Unidad[]) {
  const hijos = new Map<string | null, Unidad[]>();
  const ids = new Set(unidades.map((u) => u.id));
  for (const u of unidades) {
    const k = u.padre_id && ids.has(u.padre_id) ? u.padre_id : null;
    if (!hijos.has(k)) hijos.set(k, []);
    hijos.get(k)!.push(u);
  }
  const out: { u: Unidad; nivel: number; hijos: number }[] = [];
  const visto = new Set<string>();
  const ir = (padre: string | null, nivel: number) => {
    for (const u of hijos.get(padre) ?? []) {
      if (visto.has(u.id)) continue;
      visto.add(u.id);
      out.push({ u, nivel, hijos: (hijos.get(u.id) ?? []).length });
      ir(u.id, nivel + 1);
    }
  };
  ir(null, 0);
  for (const u of unidades) if (!visto.has(u.id)) out.push({ u, nivel: 0, hijos: 0 });
  return out;
}

/** Ruta jerárquica de una unidad («Presidencia › VP Ejecutiva › Gerencia»). */
export function rutaDe(u: Unidad, porId: Map<string, Unidad>) {
  const partes: string[] = [];
  let cur: Unidad | undefined = u;
  let n = 0;
  while (cur && n++ < 30) { partes.unshift(cur.nombre); cur = cur.padre_id ? porId.get(cur.padre_id) : undefined; }
  return partes;
}

// Abreviaturas y palabras vacías de los nombres de unidad en español. Son convenciones de la lengua, no de un cliente.
const ABREVIATURAS: Record<string, string> = {
  vp: "vicepresidencia", vpe: "vicepresidencia ejecutiva", gcia: "gerencia", ger: "gerencia", gte: "gerencia",
  coord: "coordinacion", dir: "direccion", dpto: "departamento", depto: "departamento", dept: "departamento",
  // Recortes habituales en hojas de cálculo de personal («COORD MONITOREO DE SERV. TEC.»).
  serv: "servicios", ppal: "principal", agreg: "agregados", superv: "supervision", oper: "operaciones", proc: "procesos",
  trad: "tradicionales", prev: "prevencion", adm: "administracion", admin: "administracion", tec: "tecnologicos", tecn: "tecnologicos",
  jd: "junta directiva", ti: "tecnologia informacion",
};
const VACIAS = new Set(["de", "la", "del", "y", "el", "los", "las", "en", "para", "a", "e", "al"]);

/** Llave de comparación: normalizado, abreviaturas expandidas, sin palabras vacías. «VP. Tecnología de Información» ≈ «Vicepresidencia de Tecnología de la Información». */
export function llaveUnidad(t: string) {
  return normalizar(t).split(" ").map((w) => ABREVIATURAS[w] ?? w).join(" ").split(" ").filter((w) => w && !VACIAS.has(w))
    .map((w) => (w.length > 5 && /[lnrd]es$/.test(w) ? w.slice(0, -2) : w.length > 4 && w.endsWith("s") ? w.slice(0, -1) : w)) // singular aproximado
    .join(" ");
}

/**
 * Parecido entre dos llaves (0 a 1). Pesa más que las palabras del texto buscado estén en el candidato
 * («Gerencia Certificación Medios de Pago» → «Gerencia de Gestión de Certificación de Medios de Pago»).
 */
export function parecidoLlaves(a: string, b: string) {
  const A = new Set(a.split(" ").filter(Boolean)), B = new Set(b.split(" ").filter(Boolean));
  if (!A.size || !B.size) return 0;
  let comun = 0;
  for (const w of A) if (B.has(w)) comun++;
  return 0.6 * (comun / A.size) + 0.4 * (comun / B.size);
}

// Del titular a su unidad: «Gerente de Tesorería» → «Gerencia de Tesorería». Convención de la lengua, no de un cliente.
const TITULARES: [RegExp, string][] = [
  [/^vicepresident[ea]s? ejecutiv[oa]s?\b/i, "Vicepresidencia Ejecutiva"], [/^vicepresident[ea]s?\b/i, "Vicepresidencia"],
  [/^president[ea]s? ejecutiv[oa]s?\b/i, "Presidencia Ejecutiva"], [/^president[ea]s?\b/i, "Presidencia"],
  [/^gerentes?\b/i, "Gerencia"], [/^coordinador(a|es)?\b/i, "Coordinación"], [/^director(a|es)?\b/i, "Dirección"],
  [/^jef[ea]s? de departamento\b/i, "Departamento"], [/^oficial(es)?\b/i, "Oficialía"], [/^secretari[oa]s?\b/i, "Secretaría"],
  [/^vpe\b/i, "Vicepresidencia Ejecutiva"], [/^vp\b/i, "Vicepresidencia"],
];
/** Nombre de la unidad que encabeza un cargo, o null si el texto no empieza por un titular conocido. */
export function unidadDeCargo(t: string) {
  const x = t.trim();
  for (const [re, u] of TITULARES) if (re.test(x)) return x.replace(re, u);
  return null;
}

/**
 * Resolución de nombres de unidad en memoria (para importar muchos documentos sin una consulta por nombre).
 * `exacta` reconoce por nombre oficial o alias; `sugerir` propone la más parecida para la bandeja (no asigna sola).
 */
export function resolutorUnidades(unidades: { id: string; nombre: string; activa?: boolean }[], alias: { unidad_id: string; texto: string }[]) {
  const porLlave = new Map<string, string | null>(); // null = ambigua (dos unidades con la misma llave)
  const poner = (texto: string, id: string) => {
    const k = llaveUnidad(texto);
    if (!k) return;
    const ya = porLlave.get(k);
    porLlave.set(k, ya === undefined || ya === id ? id : null);
  };
  for (const u of unidades) if (u.activa !== false) poner(u.nombre, u.id);
  for (const a of alias) poner(a.texto, a.unidad_id);
  const candidatas = unidades.filter((u) => u.activa !== false).map((u) => ({ id: u.id, nombre: u.nombre, k: llaveUnidad(u.nombre) }));
  return {
    exacta(texto: string) { return porLlave.get(llaveUnidad(texto)) ?? null; },
    sugerir(texto: string, minimo = 0.75) {
      const k = llaveUnidad(texto);
      let mejor: { id: string; nombre: string; puntaje: number } | null = null;
      for (const c of candidatas) {
        const puntaje = parecidoLlaves(k, c.k);
        if (puntaje >= minimo && (!mejor || puntaje > mejor.puntaje)) mejor = { id: c.id, nombre: c.nombre, puntaje };
      }
      return mejor;
    },
  };
}
