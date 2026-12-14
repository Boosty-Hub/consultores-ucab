import { anonimizar } from "@/lib/ingesta";
import { supa } from "@/lib/supabase/server";
import type { Proyecto } from "@/lib/datos";

/** ¿El proyecto oculta los nombres de personas en pantalla? (sin configurar = sí, por prudencia) */
export function ocultaNombres(p: Pick<Proyecto, "config">) {
  return p.config.ocultar_nombres !== false;
}

export type Mascara = (texto: string | null | undefined) => string;

/**
 * Función que oculta en pantalla los nombres del diccionario del proyecto ([Persona]) y del equipo ([Consultor]).
 * Solo afecta lo que se muestra: la base guarda el texto original. Si el proyecto no oculta nombres, devuelve el texto tal cual.
 */
export async function mascaraDe(p: Pick<Proyecto, "id" | "config">): Promise<Mascara> {
  if (!ocultaNombres(p)) return (t) => t ?? "";
  const s = await supa();
  const [{ data: dic }, { data: equipo }] = await Promise.all([
    s.schema("evidencia").from("diccionario_nombre").select("termino, reemplazo").eq("proyecto_id", p.id),
    s.schema("core").rpc("nombres_equipo", { p_proyecto: p.id }),
  ]);
  const terminos = [
    ...((dic ?? []) as { termino: string; reemplazo: string }[]).filter((x) => x.termino.trim().length >= 3),
    ...((equipo ?? []) as { nombre: string }[]).filter((x) => x.nombre?.trim()).map((x) => ({ termino: x.nombre, reemplazo: "[Consultor]" })),
  ];
  if (!terminos.length) return (t) => t ?? "";
  return (t) => (t ? anonimizar(t, terminos) : "");
}

/** Aplica la máscara a todos los textos de un objeto (minutas, síntesis) sin tocar claves ni códigos. */
export function enmascarar<T>(x: T, m: Mascara): T {
  if (typeof x === "string") return m(x) as T;
  if (Array.isArray(x)) return x.map((v) => enmascarar(v, m)) as T;
  if (x && typeof x === "object") return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, enmascarar(v, m)])) as T;
  return x;
}
