import type { SupabaseClient } from "@supabase/supabase-js";
import { leerTabla, type Hoja } from "@/lib/tabla";
import { leerConMapeo, agregar, vistaHojas, type ConfigTabla } from "@/lib/dotacion";
import { llaveUnidad, normalizar, resolutorUnidades } from "@/lib/unidades";

const FUENTE_BANDEJA = "Tablas de dotación";
export const TABLA = /\.(xlsx|xlsm|csv)$/i;
const MAX_BYTES = 15 * 1_048_576;

type Doc = { id: string; titulo: string; nombre_archivo: string; archivo_path: string; tamano: number | null };

export async function hojasDe(s: SupabaseClient, proyectoId: string, documentoId: string) {
  const { data: d } = await s.schema("evidencia").from("documento").select("id, titulo, nombre_archivo, archivo_path, tamano").eq("proyecto_id", proyectoId).eq("id", documentoId).maybeSingle();
  const doc = d as Doc | null;
  if (!doc) throw new Error("Documento no encontrado.");
  if (!TABLA.test(doc.nombre_archivo)) throw new Error(/\.xls$/i.test(doc.nombre_archivo) ? "Formato .xls antiguo: ábrelo en Excel, guárdalo como .xlsx y vuelve a subirlo." : "Solo se leen tablas en .xlsx o .csv.");
  if ((doc.tamano ?? 0) > MAX_BYTES) throw new Error("El archivo pasa de 15 MB: separa las hojas que interesan en otro archivo.");
  const { data, error } = await s.storage.from("documentos").download(doc.archivo_path);
  if (error || !data) throw new Error("No se pudo descargar el archivo.");
  return { doc, hojas: await leerTabla(Buffer.from(await data.arrayBuffer()), doc.nombre_archivo) };
}

async function catalogo(s: SupabaseClient, proyectoId: string) {
  const org = s.schema("org");
  const [{ data: us }, { data: als }] = await Promise.all([
    org.from("unidad").select("id, nombre, padre_id, activa").eq("proyecto_id", proyectoId),
    org.from("alias").select("unidad_id, texto").eq("proyecto_id", proyectoId),
  ]);
  return { unidades: us ?? [], r: resolutorUnidades(us ?? [], als ?? []) };
}

/** De lo más específico a lo más general: la primera parte de la ruta que el catálogo reconoce. */
function resolverRuta(ruta: string[], exacta: (t: string) => string | null) {
  for (let i = ruta.length - 1; i >= 0; i--) { const id = exacta(ruta[i]); if (id) return { id, exacta: i === ruta.length - 1 }; }
  return { id: null, exacta: false };
}

/**
 * Nombres que van a la bandeja: el más específico que no se reconoció y, si ninguna parte de la ruta se reconoció,
 * también el más general (así la fila puede quedar al menos en su vicepresidencia cuando se asigne).
 */
function aBandeja(ruta: string[], resuelta: string | null) {
  if (!ruta.length) return [];
  const out = [ruta[ruta.length - 1]];
  if (!resuelta && ruta.length > 1) out.push(ruta[0]);
  return out;
}

/** Paso 1 del importador: hojas del archivo con su encabezado, columnas y sugerencia de mapeo. */
export async function abrirDocumento(s: SupabaseClient, proyectoId: string, documentoId: string, filaFija: number | null) {
  const [{ doc, hojas }, { r }] = await Promise.all([hojasDe(s, proyectoId, documentoId), catalogo(s, proyectoId)]);
  return { documento: { id: doc.id, titulo: doc.titulo }, hojas: vistaHojas(hojas, filaFija, (t) => !!r.exacta(t)) };
}

export type Vista = {
  filas: number; datos: number; ignoradas: { hoja: string; fila: number; texto: string }[]; sinValores: number;
  errores: { hoja: string; fila: number; columna: string; valor: string }[]; totales: Record<string, number>;
  agregados: Record<string, { valor: number; periodos: number }>; periodos: string[];
  unidades: { reconocidas: number; aproximadas: number; sinUnidad: number; sinReconocer: { texto: string; veces: number }[] };
  muestra: { hoja: string; fila: number; periodo: string | null; ruta: string; unidad: string | null; cargo: string | null; medida: string; valor: number }[];
  hojasSinColumnas: string[];
};

function vista(hojas: Hoja[], cfg: ConfigTabla, cat: Awaited<ReturnType<typeof catalogo>>): { v: Vista; lectura: ReturnType<typeof leerConMapeo> } {
  const l = leerConMapeo(hojas, cfg);
  const nombre = new Map(cat.unidades.map((u) => [u.id, u.nombre as string]));
  const sinRec = new Map<string, { texto: string; veces: number }>();
  const filasVistas = new Set<string>();
  let reconocidas = 0, aproximadas = 0, sinUnidad = 0;
  const unidadDeFila = new Map<string, string | null>();
  for (const d of l.datos) {
    const k = `${d.hoja}|${d.fila}`;
    if (filasVistas.has(k)) continue;
    filasVistas.add(k);
    if (!d.ruta.length) { unidadDeFila.set(k, null); continue; }
    const res = resolverRuta(d.ruta, cat.r.exacta);
    unidadDeFila.set(k, res.id);
    if (!res.id) sinUnidad++; else if (res.exacta) reconocidas++; else aproximadas++;
    if (!res.exacta) for (const t of aBandeja(d.ruta, res.id)) {
      const n = normalizar(t);
      sinRec.set(n, { texto: sinRec.get(n)?.texto ?? t, veces: (sinRec.get(n)?.veces ?? 0) + 1 });
    }
  }
  const v: Vista = {
    filas: l.filas, datos: l.datos.length, ignoradas: l.ignoradas.slice(0, 30), sinValores: l.sinValores, errores: l.errores.slice(0, 50), totales: l.totales,
    agregados: agregar(l.datos), periodos: [...new Set(l.datos.map((d) => d.periodo).filter((p): p is string => !!p))].slice(0, 60),
    unidades: { reconocidas, aproximadas, sinUnidad, sinReconocer: [...sinRec.values()].sort((a, b) => b.veces - a.veces).slice(0, 40) },
    muestra: l.datos.slice(0, 25).map((d) => { const u = unidadDeFila.get(`${d.hoja}|${d.fila}`); return { hoja: d.hoja, fila: d.fila, periodo: d.periodo, ruta: d.ruta.join(" / "), unidad: u ? nombre.get(u) ?? null : null, cargo: d.cargo, medida: d.medida, valor: d.valor }; }),
    hojasSinColumnas: l.hojasSinColumnas,
  };
  return { v, lectura: l };
}

/** Paso 2: aplica el mapeo y devuelve la vista previa (con `guardar`, además reemplaza los datos de esa lectura). */
export async function procesarTabla(s: SupabaseClient, proyectoId: string, documentoId: string, cfg: ConfigTabla, guardar: boolean, plantillaId: string | null) {
  const [{ hojas }, cat] = await Promise.all([hojasDe(s, proyectoId, documentoId), catalogo(s, proyectoId)]);
  const { v, lectura } = vista(hojas, cfg, cat);
  if (!guardar) return { vista: v, importacionId: null };
  if (!lectura.datos.length) throw new Error("El mapeo no produce ningún dato: elige al menos una columna de cifras.");
  const org = s.schema("org");
  const hojasOrden = [...cfg.hojas].sort();
  const { data: imp, error } = await org.from("importacion_tabla").upsert({
    proyecto_id: proyectoId, documento_id: documentoId, hojas: hojasOrden, plantilla_id: plantillaId, config: cfg,
    filas: lectura.filas, ignoradas: lectura.ignoradas.length + lectura.sinValores, errores: lectura.errores.length, totales_control: lectura.totales,
  }, { onConflict: "proyecto_id,documento_id,hojas" }).select("id").single();
  if (error) throw new Error(error.message);
  const { error: e2 } = await org.from("dato_dotacion").delete().eq("importacion_id", imp.id);
  if (e2) throw new Error(e2.message);
  const filas = lectura.datos.map((d) => ({
    proyecto_id: proyectoId, importacion_id: imp.id, hoja: d.hoja, fila: d.fila, periodo: d.periodo,
    unidad_ruta: d.ruta, cargo_texto: d.cargo, medida: d.medida, valor: d.valor,
  }));
  for (let i = 0; i < filas.length; i += 1000) {
    const { error: e3 } = await org.from("dato_dotacion").insert(filas.slice(i, i + 1000));
    if (e3) throw new Error(e3.message);
  }
  return { vista: v, importacionId: imp.id as string };
}

/**
 * Cruza todos los datos de dotación con el catálogo: unidad (la parte más específica de la ruta que se reconozca)
 * y cargo (la descripción de su unidad cuyo título empieza igual: «Analista» → «Analista de Cobranzas», si es una sola).
 * Los nombres específicos que no se reconocen van a la bandeja de Unidades, con sugerencia.
 */
export async function cruzarDotacion(s: SupabaseClient, proyectoId: string) {
  const org = s.schema("org");
  const [cat, { data: cs }] = await Promise.all([
    catalogo(s, proyectoId),
    org.from("cargo").select("id, titulo, unidad_id").eq("proyecto_id", proyectoId).neq("estado", "descartado").limit(5000),
  ]);
  const datos: { id: string; unidad_ruta: string[]; unidad_id: string | null; unidad_exacta: boolean; cargo_texto: string | null; cargo_id: string | null }[] = [];
  for (let desde = 0; ; desde += 1000) {
    const { data, error } = await org.from("dato_dotacion").select("id, unidad_ruta, unidad_id, unidad_exacta, cargo_texto, cargo_id").eq("proyecto_id", proyectoId).order("id").range(desde, desde + 999);
    if (error) throw new Error(error.message);
    datos.push(...(data ?? []));
    if ((data ?? []).length < 1000) break;
  }
  const cargosDe = new Map<string, { id: string; k: string }[]>();
  for (const c of cs ?? []) if (c.unidad_id) cargosDe.set(c.unidad_id, [...(cargosDe.get(c.unidad_id) ?? []), { id: c.id, k: llaveUnidad(c.titulo) }]);
  const cargoEn = (unidad: string | null, texto: string | null) => {
    if (!unidad || !texto) return null;
    const k = llaveUnidad(texto);
    const cand = cargosDe.get(unidad) ?? [];
    const iguales = cand.filter((c) => c.k === k);
    if (iguales.length === 1) return iguales[0].id;
    if (iguales.length > 1) return null;
    const empiezan = cand.filter((c) => c.k.startsWith(`${k} `));
    return empiezan.length === 1 ? empiezan[0].id : null;
  };
  const sinRec = new Map<string, { texto: string; veces: number }>();
  const vistas = new Set<string>();
  const cambios: { id: string; unidad_id: string | null; unidad_exacta: boolean; cargo_id: string | null }[] = [];
  let conUnidad = 0, conCargo = 0;
  for (const d of datos) {
    const res = d.unidad_ruta.length ? resolverRuta(d.unidad_ruta, cat.r.exacta) : { id: null, exacta: true };
    const exacta = !!res.id && res.exacta;
    // El cargo se busca solo en la unidad exacta: en una superior, «Analista» sería cualquiera.
    const cargo = exacta ? cargoEn(res.id, d.cargo_texto) : null;
    if (res.id) conUnidad++;
    if (cargo) conCargo++;
    if (!res.exacta) for (const t of aBandeja(d.unidad_ruta, res.id)) {
      const n = normalizar(t);
      const clave = `${n}|${d.unidad_ruta.join("/")}|${d.cargo_texto}`;
      if (!vistas.has(clave)) { vistas.add(clave); sinRec.set(n, { texto: sinRec.get(n)?.texto ?? t, veces: (sinRec.get(n)?.veces ?? 0) + 1 }); }
    }
    if (res.id !== d.unidad_id || exacta !== d.unidad_exacta || cargo !== d.cargo_id) cambios.push({ id: d.id, unidad_id: res.id, unidad_exacta: exacta, cargo_id: cargo });
  }
  let actualizados = 0;
  for (let i = 0; i < cambios.length; i += 500) {
    const { data, error } = await org.rpc("aplicar_cruce_dotacion", { p_proyecto: proyectoId, p_cambios: cambios.slice(i, i + 500) });
    if (error) throw new Error(error.message);
    actualizados += (data as number) ?? 0;
  }
  // Bandeja de nombres (misma mecánica que el importador de cargos).
  if (sinRec.size) {
    const { data: hay } = await org.from("alias_pendiente").select("id, normalizado, estado, fuente").eq("proyecto_id", proyectoId).in("normalizado", [...sinRec.keys()]);
    const existentes = new Map((hay ?? []).map((p) => [p.normalizado, p]));
    const nuevos: Record<string, unknown>[] = [];
    for (const [k, v] of sinRec) {
      const sug = cat.r.sugerir(v.texto);
      const p = existentes.get(k);
      if (!p) nuevos.push({ proyecto_id: proyectoId, texto: v.texto.slice(0, 300), fuente: FUENTE_BANDEJA, veces: v.veces, sugerida_id: sug?.id ?? null });
      else if (p.estado === "pendiente" && p.fuente === FUENTE_BANDEJA) await org.from("alias_pendiente").update({ veces: v.veces, sugerida_id: sug?.id ?? null }).eq("id", p.id);
    }
    if (nuevos.length) await org.from("alias_pendiente").insert(nuevos);
  }
  {
    const { data: viejos } = await org.from("alias_pendiente").select("id, normalizado").eq("proyecto_id", proyectoId).eq("estado", "pendiente").eq("fuente", FUENTE_BANDEJA);
    const sobran = (viejos ?? []).filter((p) => !sinRec.has(p.normalizado)).map((p) => p.id);
    if (sobran.length) await org.from("alias_pendiente").delete().in("id", sobran);
  }
  return { datos: datos.length, conUnidad, conCargo, actualizados, sinReconocer: sinRec.size };
}
