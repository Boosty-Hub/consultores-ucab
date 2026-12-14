import { supa } from "@/lib/supabase/server";

/**
 * Catálogos del proyecto (módulo 0). Cada proyecto define los suyos desde Configuración → Catálogos,
 * o los copia de otro proyecto. Ningún valor está fijo en el código: aquí solo vive qué tipos existen.
 */
export const TIPOS_CATALOGO: Record<string, { label: string; nota: string; ejemplo: string; modulo: string }> = {
  tipo_unidad: { label: "Tipos de unidad", nota: "Niveles de la estructura del cliente. Clasifican cada unidad del catálogo.", ejemplo: "Presidencia, Vicepresidencia ejecutiva, Vicepresidencia, Gerencia, Coordinación", modulo: "Unidades y estructura" },
  nivel_cargo: { label: "Niveles de cargo", nota: "Escalera de cargos del cliente (grupos, bandas o niveles).", ejemplo: "Nivel 1 · Alta dirección, Nivel 2 · Dirección…", modulo: "Cargos" },
  familia_cargo: { label: "Familias de cargo", nota: "Agrupan cargos parecidos para proponer el cargo patrón.", ejemplo: "Tecnología, Finanzas, Comercial…", modulo: "Cargos" },
  banda_proceso: { label: "Bandas del mapa de procesos", nota: "Las que use el mapa del cliente (3, 5 o las que sean).", ejemplo: "Estratégicos, Medulares, Apoyo…", modulo: "Procesos" },
  lente_proceso: { label: "Lentes de análisis de procesos", nota: "Marcas para mirar los procesos con la metodología del proyecto.", ejemplo: "Crítico para la continuidad, Con fricción", modulo: "Procesos" },
  criterio_diseno: { label: "Criterios de diseño", nota: "Con qué se evalúan las alternativas del modelo propuesto.", ejemplo: "Rendición de cuentas, Eficiencia, Agilidad…", modulo: "Modelo propuesto" },
  seccion_informe: { label: "Secciones del informe", nota: "Estructura del informe que se entrega al cliente.", ejemplo: "Estrategia y gobierno, Estructura, Procesos y soporte…", modulo: "Informe" },
  tipo_documento: { label: "Tipos de documento", nota: "Clasifican lo que entra en Documentos para llevarlo a su módulo.", ejemplo: "Organigrama, Descripción de cargo, Inventario de procesos…", modulo: "Documentos" },
};

export type ItemCatalogo = { id: string; tipo: string; clave: string; nombre: string; descripcion: string | null; orden: number; activo: boolean };

/** Ítems de un proyecto agrupados por tipo (activos primero, luego por orden). */
export async function catalogosDe(proyectoId: string, tipos?: string[]) {
  const s = await supa();
  let q = s.schema("core").from("catalogo_proyecto").select("id, tipo, clave, nombre, descripcion, orden, activo").eq("proyecto_id", proyectoId);
  if (tipos?.length) q = q.in("tipo", tipos);
  const { data } = await q.order("orden").order("nombre");
  const porTipo: Record<string, ItemCatalogo[]> = {};
  for (const it of (data ?? []) as ItemCatalogo[]) (porTipo[it.tipo] ??= []).push(it);
  return porTipo;
}
