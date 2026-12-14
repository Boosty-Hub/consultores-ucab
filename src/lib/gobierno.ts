import type { SupabaseClient } from "@supabase/supabase-js";
import { aNumero } from "@/lib/tabla";
import { llaveUnidad, normalizar, resolutorUnidades, unidadDeCargo } from "@/lib/unidades";

/**
 * Gobierno: comités (con su composición según cada fuente) y niveles de aprobación por monto.
 * Los nombres de miembros y aprobadores se cruzan con unidades, comités, cargos y niveles de cargo del proyecto.
 */
const FUENTE_BANDEJA = "Comités y aprobaciones";
const limpio = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
const ESTADOS: Record<string, string> = { activo: "activo", activos: "activo", vigente: "activo", nuevo: "nuevo", nuevos: "nuevo", suprimido: "suprimido", suprimidos: "suprimido", eliminado: "suprimido", inactivo: "suprimido", propuesto: "propuesto" };

export type LineaComite = { nombre: string; clasificacion: string | null; estado: string; anio: number | null; preside: string[]; secretaria: string[]; miembros: string[]; frecuencia: string | null; documentacion: string | null; linea: number };
export type LineaNivel = { operacion: string; aprobador: string; desde: number | null; hasta: number | null; moneda: string | null; condicion: string | null; linea: number };

const lista = (t: string | undefined) => (t ?? "").split(/\s*;\s*/).map(limpio).filter((x) => x.length > 1);

/** «Nombre | Clasificación | Estado | Año | Preside | Secretaría | Miembros separados por ; | Frecuencia | Documentación» */
export function leerComites(texto: string) {
  const out: LineaComite[] = [];
  const errores: string[] = [];
  texto.split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return;
    const c = l.split(/\t|\|/).map(limpio);
    if (!c[0] || c[0].length < 2) { errores.push(`línea ${i + 1}: falta el nombre`); return; }
    const estado = c[2] ? ESTADOS[normalizar(c[2])] : "activo";
    if (!estado) { errores.push(`línea ${i + 1}: estado «${c[2]}» no reconocido (activo, nuevo, suprimido o propuesto)`); return; }
    const anio = c[3] ? Number(c[3]) : null;
    if (anio !== null && !(anio >= 1900 && anio <= 2100)) { errores.push(`línea ${i + 1}: año «${c[3]}» no válido`); return; }
    out.push({ nombre: c[0].slice(0, 200), clasificacion: c[1] || null, estado, anio, preside: lista(c[4]), secretaria: lista(c[5]), miembros: lista(c[6]), frecuencia: c[7] || null, documentacion: c[8] || null, linea: i + 1 });
  });
  return { lineas: out, errores };
}

/** «Operación | Aprobador | Desde | Hasta | Moneda | Condición». Montos con o sin separadores de miles. */
export function leerNiveles(texto: string) {
  const out: LineaNivel[] = [];
  const errores: string[] = [];
  texto.split(/\r?\n/).forEach((l, i) => {
    if (!l.trim()) return;
    const c = l.split(/\t|\|/).map(limpio);
    if (!c[0] || !c[1]) { errores.push(`línea ${i + 1}: faltan la operación o el aprobador`); return; }
    const num = (t: string | undefined) => { if (!t) return null; const n = aNumero(t.replace(/^[^\d-]+/, "")); return n === null || Number.isNaN(n) ? NaN : n; };
    const desde = num(c[2]), hasta = num(c[3]);
    if (Number.isNaN(desde) || Number.isNaN(hasta)) { errores.push(`línea ${i + 1}: monto no numérico`); return; }
    if (desde !== null && hasta !== null && hasta < desde) { errores.push(`línea ${i + 1}: el monto hasta es menor que el desde`); return; }
    out.push({ operacion: c[0].slice(0, 300), aprobador: c[1].slice(0, 300), desde, hasta, moneda: c[4] || null, condicion: c[5] || null, linea: i + 1 });
  });
  return { lineas: out, errores };
}

/** Quita «Comité de» para comparar nombres de comité. */
export const llaveComite = (t: string) => llaveUnidad(t.replace(/^\s*comit[eé]s?\s+(de(l| la| los)?\s+)?/i, ""));

export async function resolutorGobierno(s: SupabaseClient, proyectoId: string) {
  const org = s.schema("org");
  const [{ data: us }, { data: als }, { data: cms }, { data: cs }, { data: niveles }] = await Promise.all([
    org.from("unidad").select("id, nombre, padre_id, activa").eq("proyecto_id", proyectoId),
    org.from("alias").select("unidad_id, texto").eq("proyecto_id", proyectoId),
    org.from("comite").select("id, nombre, estado").eq("proyecto_id", proyectoId),
    org.from("cargo").select("id, titulo, unidad_id").eq("proyecto_id", proyectoId).neq("estado", "descartado").limit(5000),
    s.schema("core").from("catalogo_proyecto").select("tipo, clave, nombre").eq("proyecto_id", proyectoId).in("tipo", ["nivel_cargo", "tipo_unidad"]).eq("activo", true),
  ]);
  const r = resolutorUnidades(us ?? [], als ?? []);
  const comites = new Map((cms ?? []).map((c) => [llaveComite(c.nombre), c.id as string]));
  // Un título de cargo que se repite en varias unidades («Analista») no identifica a nadie: solo vale si es único.
  const cargos = new Map<string, string | null>();
  for (const c of cs ?? []) { const k = llaveUnidad(c.titulo); cargos.set(k, cargos.has(k) ? null : c.id); }
  const cat = (tipo: string) => new Map((niveles ?? []).filter((n) => n.tipo === tipo).flatMap((n) => [[llaveUnidad(n.nombre), n.clave as string], [llaveUnidad(n.clave.replace(/_/g, " ")), n.clave as string]]));
  const nivel = cat("nivel_cargo"), tipos = cat("tipo_unidad");
  return {
    r,
    resolver(t: string) {
      const comite = /comit/i.test(t) ? comites.get(llaveComite(t)) ?? null : null;
      if (comite) return { unidad_id: null, comite_id: comite, cargo_id: null, nivel_cargo: null, tipo_unidad: null };
      const unidad = r.exacta(t) ?? (unidadDeCargo(t) ? r.exacta(unidadDeCargo(t)!) : null);
      const cargo = cargos.get(llaveUnidad(t)) ?? null;
      const nv = !unidad && !cargo ? nivel.get(llaveUnidad(t)) ?? null : null;
      // «Vicepresidentes» o «Gerentes»: los titulares de todo un tipo de unidad.
      const tp = !unidad && !cargo && !nv ? tipos.get(llaveUnidad(unidadDeCargo(t) ?? t)) ?? null : null;
      return { unidad_id: unidad, comite_id: null, cargo_id: cargo, nivel_cargo: nv, tipo_unidad: tp };
    },
  };
}
export type Resuelto = { unidad_id: string | null; comite_id: string | null; cargo_id: string | null; nivel_cargo: string | null; tipo_unidad: string | null };
export const resuelto = (x: Partial<Resuelto>) => !!(x.unidad_id || x.comite_id || x.cargo_id || x.nivel_cargo || x.tipo_unidad);

/** Vuelve a cruzar miembros y aprobadores con el catálogo y deja en la bandeja lo que no reconoce. */
export async function cruzarGobierno(s: SupabaseClient, proyectoId: string) {
  const org = s.schema("org");
  const g = await resolutorGobierno(s, proyectoId);
  const [{ data: ms }, { data: ns }] = await Promise.all([
    org.from("comite_miembro").select("id, texto, unidad_id, cargo_id").eq("proyecto_id", proyectoId).limit(10000),
    org.from("nivel_aprobacion").select("id, aprobador_texto, unidad_id, comite_id, cargo_id, nivel_cargo, tipo_unidad").eq("proyecto_id", proyectoId).limit(10000),
  ]);
  const sinRec = new Map<string, { texto: string; veces: number }>();
  const anotar = (t: string) => { const k = normalizar(t); sinRec.set(k, { texto: sinRec.get(k)?.texto ?? t, veces: (sinRec.get(k)?.veces ?? 0) + 1 }); };
  let miembros = 0, aprobadores = 0;
  for (const m of ms ?? []) {
    const x = g.resolver(m.texto);
    if (x.unidad_id || x.cargo_id) miembros++; else anotar(m.texto);
    if (x.unidad_id !== m.unidad_id || x.cargo_id !== m.cargo_id) await org.from("comite_miembro").update({ unidad_id: x.unidad_id, cargo_id: x.cargo_id }).eq("id", m.id);
  }
  for (const n of ns ?? []) {
    const x = g.resolver(n.aprobador_texto);
    if (resuelto(x)) aprobadores++; else anotar(n.aprobador_texto);
    if (x.unidad_id !== n.unidad_id || x.comite_id !== n.comite_id || x.cargo_id !== n.cargo_id || x.nivel_cargo !== n.nivel_cargo || x.tipo_unidad !== n.tipo_unidad) await org.from("nivel_aprobacion").update(x).eq("id", n.id);
  }
  const claves = [...sinRec.keys()];
  const { data: hay } = await org.from("alias_pendiente").select("id, normalizado, estado, fuente").eq("proyecto_id", proyectoId).in("normalizado", claves.length ? claves : ["-"]);
  const existentes = new Map((hay ?? []).map((p) => [p.normalizado, p]));
  const nuevos: Record<string, unknown>[] = [];
  for (const [k, v] of sinRec) {
    const sug = g.r.sugerir(unidadDeCargo(v.texto) ?? v.texto);
    const p = existentes.get(k);
    if (!p) nuevos.push({ proyecto_id: proyectoId, texto: v.texto.slice(0, 300), fuente: FUENTE_BANDEJA, veces: v.veces, sugerida_id: sug?.id ?? null });
    else if (p.estado === "pendiente" && p.fuente === FUENTE_BANDEJA) await org.from("alias_pendiente").update({ veces: v.veces, sugerida_id: sug?.id ?? null }).eq("id", p.id);
  }
  if (nuevos.length) await org.from("alias_pendiente").insert(nuevos);
  const { data: viejos } = await org.from("alias_pendiente").select("id, normalizado").eq("proyecto_id", proyectoId).eq("estado", "pendiente").eq("fuente", FUENTE_BANDEJA);
  const sobran = (viejos ?? []).filter((p) => !sinRec.has(p.normalizado)).map((p) => p.id);
  if (sobran.length) await org.from("alias_pendiente").delete().in("id", sobran);
  return { miembros: (ms ?? []).length, miembrosReconocidos: miembros, aprobadores: (ns ?? []).length, aprobadoresReconocidos: aprobadores, sinReconocer: sinRec.size };
}
