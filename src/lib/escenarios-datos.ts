// Lectura de escenarios con la sesión del usuario (la RLS manda).
import { supa } from "@/lib/supabase/server";
import { unidadesDe } from "@/lib/unidades";
import type { Fusion, UnidadRef } from "@/lib/escenarios";
import type { NodoOrg } from "@/lib/organigrama";

export type Escenario = {
  id: string; numero: number; codigo: string; nombre: string; descripcion: string | null; base_id: string | null; estado: string;
  congelado_en: string | null; creado_en: string; actualizado_en: string; mesa_id: string | null; rama: boolean;
};
type FilaEsc = { id: string; ref: string; padre_id: string | null; nombre: string; codigo: string | null; tipo: string | null; activa: boolean; nota: string | null; orden: number };
export type Cambio = { id: number; ref: string; accion: string; nombre: string; detalle: Record<string, unknown>; nota: string | null; por: string | null; en: string };

export async function escenariosDe(proyectoId: string) {
  const s = await supa();
  const { data } = await s.schema("org").from("escenario").select("id, numero, codigo, nombre, descripcion, base_id, estado, congelado_en, creado_en, actualizado_en, mesa_id, rama").eq("proyecto_id", proyectoId).order("numero");
  return (data ?? []) as Escenario[];
}

/** Unidades de un escenario (por páginas: PostgREST corta en 1000 filas). */
export async function filasEscenario(escenarioId: string) {
  const s = await supa();
  const out: FilaEsc[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data } = await s.schema("org").from("escenario_unidad").select("id, ref, padre_id, nombre, codigo, tipo, activa, nota, orden").eq("escenario_id", escenarioId).order("orden").order("nombre").range(desde, desde + 999);
    out.push(...((data ?? []) as FilaEsc[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

export async function cambiosDe(escenarioIds: string[]) {
  if (!escenarioIds.length) return [] as (Cambio & { escenario_id: string })[];
  const s = await supa();
  const { data } = await s.schema("org").from("escenario_cambio").select("id, escenario_id, ref, accion, nombre, detalle, nota, por, en").in("escenario_id", escenarioIds).order("en", { ascending: false }).limit(1000);
  return (data ?? []) as (Cambio & { escenario_id: string })[];
}

/** Cadena de bases de un escenario (él mismo primero): sus fusiones valen al compararlo con el actual. */
export function cadena(id: string, todos: Escenario[]) {
  const porId = new Map(todos.map((e) => [e.id, e]));
  const out: string[] = [];
  for (let cur: string | null = id, n = 0; cur && n < 20; n++) { out.push(cur); cur = porId.get(cur)?.base_id ?? null; }
  return out;
}

export const fusionesDe = (cambios: Cambio[]): Fusion[] =>
  cambios.filter((c) => c.accion === "fusiona" && typeof c.detalle.destino_ref === "string").map((c) => ({ origen_ref: c.ref, destino_ref: c.detalle.destino_ref as string, nota: c.nota }));

/** La estructura actual como referencia (ref = id de la unidad). */
export async function estructuraActual(proyectoId: string) {
  const unidades = await unidadesDe(proyectoId);
  const refs: UnidadRef[] = unidades.map((u) => ({ ref: u.id, id: u.id, nombre: u.nombre, codigo: u.codigo, tipo: u.tipo, padre_ref: u.padre_id, activa: u.activa }));
  return { unidades, refs };
}

export function refsDe(filas: FilaEsc[]): UnidadRef[] {
  const refDe = new Map(filas.map((f) => [f.id, f.ref]));
  return filas.map((f) => ({ ref: f.ref, id: f.id, nombre: f.nombre, codigo: f.codigo, tipo: f.tipo, padre_ref: f.padre_id ? refDe.get(f.padre_id) ?? null : null, activa: f.activa }));
}

export function nodosDe(filas: FilaEsc[], cargosPorUnidad: Map<string, number>): (NodoOrg & { ref: string; nota: string | null })[] {
  return filas.map((f) => ({ id: f.id, ref: f.ref, nombre: f.nombre, codigo: f.codigo, tipo: f.tipo, padre_id: f.padre_id, activa: f.activa, cargos: cargosPorUnidad.get(f.ref) ?? 0, nota: f.nota }));
}

/** Cargos descritos por unidad del actual (las copias los heredan por `ref`). */
export async function cargosPorUnidad(proyectoId: string) {
  const s = await supa();
  const n = new Map<string, number>();
  for (let desde = 0; ; desde += 1000) {
    const { data } = await s.schema("org").from("cargo").select("unidad_id").eq("proyecto_id", proyectoId).neq("estado", "descartado").not("unidad_id", "is", null).range(desde, desde + 999);
    for (const c of data ?? []) n.set(c.unidad_id!, (n.get(c.unidad_id!) ?? 0) + 1);
    if (!data || data.length < 1000) break;
  }
  return n;
}
