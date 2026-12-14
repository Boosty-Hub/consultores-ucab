import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizar, type Unidad } from "@/lib/unidades";

/**
 * Motor de cruces: reglas genéricas que comparan fuentes y producen alertas con su referencia.
 * Ninguna regla conoce a un cliente. Cada proyecto activa las que quiera y ajusta su umbral
 * (core.proyecto.config.reglas_cruce = { clave: { activa, umbral } }).
 * Agregar una regla = agregar una entrada aquí; el resto (bandeja, configuración) la toma sola.
 */
export type Referencia = { tipo: "unidad" | "entrevista" | "pendiente"; id: string; etiqueta: string };
export type Caso = { clave: string; titulo: string; detalle?: string; referencias: Referencia[] };
type Ctx = { s: SupabaseClient; proyectoId: string; umbral: number; cache: Map<string, unknown> };

export type Regla = {
  clave: string;
  modulo: string;
  nombre: string;
  descripcion: string;
  umbral?: { etiqueta: string; defecto: number; min: number; max: number; paso: number };
  evaluar: (c: Ctx) => Promise<Caso[]>;
};

async function unidades(c: Ctx) {
  if (!c.cache.has("unidades")) {
    const { data } = await c.s.schema("org").from("unidad").select("id, nombre, nombre_norm, tipo, padre_id, activa").eq("proyecto_id", c.proyectoId);
    c.cache.set("unidades", (data ?? []) as Unidad[]);
  }
  return (c.cache.get("unidades") as Unidad[]).filter((u) => u.activa);
}

type Minuta = { entrevista_id: string; version: number; estado: string; contenido: { resumen?: string } | null };
async function minutasVigentes(c: Ctx) {
  if (!c.cache.has("minutas")) {
    const ev = c.s.schema("evidencia");
    const [{ data: ents }, { data: mins }] = await Promise.all([
      ev.from("entrevista").select("id, codigo, area, estado, fecha").eq("proyecto_id", c.proyectoId).eq("serie", "E"),
      ev.from("minuta").select("entrevista_id, version, estado, contenido").eq("proyecto_id", c.proyectoId).in("estado", ["revisada", "borrador"]).order("version", { ascending: false }),
    ]);
    const vigente = new Map<string, Minuta>();
    for (const m of (mins ?? []) as Minuta[]) {
      const ya = vigente.get(m.entrevista_id);
      if (!ya || (ya.estado !== "revisada" && m.estado === "revisada")) vigente.set(m.entrevista_id, m);
    }
    c.cache.set("minutas", { ents: ents ?? [], vigente });
  }
  return c.cache.get("minutas") as { ents: { id: string; codigo: string; area: string | null; estado: string; fecha: string | null }[]; vigente: Map<string, Minuta> };
}

/** Parecido entre dos textos: proporción de grupos de 3 palabras en común (0 a 1). */
export function parecido(a: string, b: string) {
  const grupos = (t: string) => {
    const w = normalizar(t).split(" ").filter(Boolean);
    const g = new Set<string>();
    for (let i = 0; i + 2 < w.length; i++) g.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
    return g;
  };
  const A = grupos(a), B = grupos(b);
  if (!A.size || !B.size) return 0;
  let comun = 0;
  for (const x of A) if (B.has(x)) comun++;
  return comun / Math.min(A.size, B.size);
}

const ref = (u: { id: string; nombre: string }): Referencia => ({ tipo: "unidad", id: u.id, etiqueta: u.nombre });

export const REGLAS: Regla[] = [
  {
    clave: "unidad_sin_tipo",
    modulo: "Unidades",
    nombre: "Unidad sin tipo",
    descripcion: "Unidades activas a las que no se les asignó un tipo del catálogo (presidencia, vicepresidencia, gerencia…).",
    async evaluar(c) {
      const sin = (await unidades(c)).filter((u) => !u.tipo);
      return sin.length ? [{ clave: "total", titulo: `${sin.length} unidad(es) sin tipo`, detalle: "Sin tipo no se puede comparar niveles ni contar tramos de control.", referencias: sin.slice(0, 40).map(ref) }] : [];
    },
  },
  {
    clave: "unidad_sin_superior",
    modulo: "Unidades",
    nombre: "Unidades sueltas en la estructura",
    descripcion: "Más unidades sin superior de las que admite la estructura (normalmente solo la cabeza de la organización).",
    umbral: { etiqueta: "Unidades sin superior admitidas", defecto: 1, min: 0, max: 20, paso: 1 },
    async evaluar(c) {
      const raices = (await unidades(c)).filter((u) => !u.padre_id);
      return raices.length > c.umbral
        ? [{ clave: "total", titulo: `${raices.length} unidades sin unidad superior`, detalle: `Se admiten ${c.umbral}. Las demás deberían colgar de alguna unidad.`, referencias: raices.slice(0, 40).map(ref) }]
        : [];
    },
  },
  {
    clave: "unidad_nombre_repetido",
    modulo: "Unidades",
    nombre: "Nombre de unidad repetido",
    descripcion: "Dos unidades activas con el mismo nombre (sin contar tildes ni signos). Suele ser un duplicado o falta precisar el nombre.",
    async evaluar(c) {
      const grupos = new Map<string, Unidad[]>();
      for (const u of await unidades(c)) grupos.set(u.nombre_norm, [...(grupos.get(u.nombre_norm) ?? []), u]);
      return [...grupos.entries()].filter(([, us]) => us.length > 1)
        .map(([k, us]) => ({ clave: k, titulo: `«${us[0].nombre}» aparece ${us.length} veces`, referencias: us.map(ref) }));
    },
  },
  {
    clave: "nombres_sin_reconocer",
    modulo: "Unidades",
    nombre: "Nombres de unidad sin reconocer",
    descripcion: "Nombres que trajeron los documentos y que el catálogo no reconoce. Cuentan los que aparecieron al menos N veces.",
    umbral: { etiqueta: "Veces mínimas", defecto: 1, min: 1, max: 20, paso: 1 },
    async evaluar(c) {
      const { data } = await c.s.schema("org").from("alias_pendiente").select("id, texto, veces").eq("proyecto_id", c.proyectoId).eq("estado", "pendiente").gte("veces", c.umbral).order("veces", { ascending: false });
      const n = data?.length ?? 0;
      return n ? [{ clave: "total", titulo: `${n} nombre(s) de unidad sin reconocer`, detalle: "Asígnalos en Unidades → Nombres sin reconocer para que los próximos documentos se crucen solos.", referencias: (data ?? []).slice(0, 30).map((x) => ({ tipo: "pendiente", id: x.id, etiqueta: x.veces > 1 ? `${x.texto} (${x.veces})` : x.texto })) }] : [];
    },
  },
  {
    clave: "resumen_entrevista_repetido",
    modulo: "Entrevistas",
    nombre: "Resúmenes de entrevista casi iguales",
    descripcion: "Dos entrevistas cuyo resumen vigente coincide en gran parte. Suele ser un error al copiar y pegar.",
    umbral: { etiqueta: "Parecido mínimo (%)", defecto: 80, min: 40, max: 100, paso: 5 },
    async evaluar(c) {
      const { ents, vigente } = await minutasVigentes(c);
      const con = ents.filter((e) => (vigente.get(e.id)?.contenido?.resumen ?? "").trim().split(/\s+/).length >= 30);
      const casos: Caso[] = [];
      for (let i = 0; i < con.length; i++) for (let j = i + 1; j < con.length; j++) {
        const a = con[i], b = con[j];
        const pct = Math.round(parecido(vigente.get(a.id)!.contenido!.resumen!, vigente.get(b.id)!.contenido!.resumen!) * 100);
        if (pct >= c.umbral) {
          const [x, y] = [a, b].sort((m, n) => m.codigo.localeCompare(n.codigo));
          casos.push({ clave: `${x.id}:${y.id}`, titulo: `Los resúmenes de ${x.codigo} y ${y.codigo} coinciden en un ${pct} %`, detalle: `${x.codigo}${x.area ? ` (${x.area})` : ""} y ${y.codigo}${y.area ? ` (${y.area})` : ""}. Revisa si uno se copió del otro.`, referencias: [x, y].map((e) => ({ tipo: "entrevista", id: e.codigo, etiqueta: e.codigo })) });
        }
      }
      return casos;
    },
  },
  {
    clave: "entrevista_sin_resumen",
    modulo: "Entrevistas",
    nombre: "Entrevista realizada sin resumen",
    descripcion: "Entrevistas que ya ocurrieron hace más de N días y todavía no tienen resumen escrito.",
    umbral: { etiqueta: "Días de espera", defecto: 5, min: 1, max: 60, paso: 1 },
    async evaluar(c) {
      const { ents, vigente } = await minutasVigentes(c);
      const limite = Date.now() - c.umbral * 86_400_000;
      const atrasadas = ents.filter((e) => e.fecha && Date.parse(e.fecha) < limite && !["por_agendar", "agendada", "cancelada", "rechazada"].includes(e.estado) && !(vigente.get(e.id)?.contenido?.resumen ?? "").trim());
      return atrasadas.map((e) => ({ clave: e.id, titulo: `${e.codigo} lleva más de ${c.umbral} días sin resumen`, referencias: [{ tipo: "entrevista", id: e.codigo, etiqueta: e.codigo }] }));
    },
  },
];

export type ConfigRegla = { activa: boolean; umbral: number };

/** Configuración efectiva de cada regla en un proyecto (por defecto, todas activas con su umbral de fábrica). */
export function configReglas(config: Record<string, unknown>): Record<string, ConfigRegla> {
  const guardada = (config.reglas_cruce ?? {}) as Record<string, Partial<ConfigRegla>>;
  return Object.fromEntries(REGLAS.map((r) => {
    const g = guardada[r.clave] ?? {};
    const u = typeof g.umbral === "number" && r.umbral ? Math.min(r.umbral.max, Math.max(r.umbral.min, g.umbral)) : r.umbral?.defecto ?? 0;
    return [r.clave, { activa: g.activa !== false, umbral: u }];
  }));
}

/**
 * Evalúa las reglas activas y sincroniza la bandeja: casos nuevos entran abiertos; los que ya estaban abiertos
 * o resueltos se actualizan (y se reabren); los descartados o convertidos se respetan; los abiertos que ya no
 * se dan pasan a resueltos.
 */
export async function evaluarReglas(s: SupabaseClient, proyectoId: string, config: Record<string, unknown>) {
  const cfg = configReglas(config);
  const cache = new Map<string, unknown>();
  const ev = s.schema("evidencia");
  const ahora = new Date().toISOString();
  const r = { nuevas: 0, abiertas: 0, resueltas: 0, errores: [] as string[] };
  for (const regla of REGLAS) {
    if (!cfg[regla.clave].activa) continue;
    let casos: Caso[];
    try { casos = await regla.evaluar({ s, proyectoId, umbral: cfg[regla.clave].umbral, cache }); }
    catch (e) { r.errores.push(`${regla.nombre}: ${(e as Error).message}`); continue; }
    const { data: hay } = await ev.from("alerta").select("id, clave, estado").eq("proyecto_id", proyectoId).eq("regla", regla.clave);
    const porClave = new Map((hay ?? []).map((a) => [a.clave, a]));
    for (const c of casos) {
      const ya = porClave.get(c.clave);
      const datos = { titulo: c.titulo.slice(0, 300), detalle: c.detalle?.slice(0, 4000) ?? null, referencias: c.referencias, vista_en: ahora };
      if (!ya) {
        const { error } = await ev.from("alerta").insert({ proyecto_id: proyectoId, regla: regla.clave, clave: c.clave.slice(0, 300), modulo: regla.modulo, ...datos });
        if (error) r.errores.push(error.message); else r.nuevas++;
      } else {
        const reabre = ya.estado === "abierta" || ya.estado === "resuelta";
        await ev.from("alerta").update(reabre ? { ...datos, estado: "abierta" } : { vista_en: ahora }).eq("id", ya.id);
        if (reabre) r.abiertas++;
      }
      porClave.delete(c.clave);
    }
    const idos = [...porClave.values()].filter((a) => a.estado === "abierta").map((a) => a.id);
    if (idos.length) { await ev.from("alerta").update({ estado: "resuelta" }).in("id", idos); r.resueltas += idos.length; }
  }
  return r;
}
