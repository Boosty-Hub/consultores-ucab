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
