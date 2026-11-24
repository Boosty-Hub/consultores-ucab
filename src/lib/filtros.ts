import { cookies } from "next/headers";

/**
 * Filtros globales de un proyecto (área y dimensión). Se eligen una vez en la barra superior y viajan
 * entre Panorama, Entrevistas y Hallazgos. Viven en una cookie por proyecto: es preferencia de vista, no dato.
 */
export type Filtros = { area: string | null; dim: string | null };

export const nombreCookieFiltros = (codigo: string) => `f_${codigo.toUpperCase()}`;

export async function filtrosDe(codigo: string): Promise<Filtros> {
  const c = (await cookies()).get(nombreCookieFiltros(codigo))?.value;
  if (!c) return { area: null, dim: null };
  try {
    const v = JSON.parse(decodeURIComponent(c)) as Partial<Filtros>;
    return {
      area: typeof v.area === "string" && /^[0-9a-f-]{36}$/.test(v.area) ? v.area : null,
      dim: typeof v.dim === "string" && /^[a-z0-9_]{2,40}$/.test(v.dim) ? v.dim : null,
    };
  } catch {
    return { area: null, dim: null };
  }
}

/** Valor efectivo: el parámetro de la URL manda sobre el filtro global ("" en la URL = sin filtro). */
export function efectivo(param: string | string[] | undefined, global: string | null) {
  if (typeof param === "string") return param || null;
  return global;
}
