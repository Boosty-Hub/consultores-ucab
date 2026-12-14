import type { SupabaseClient } from "@supabase/supabase-js";
import { textoDeDocx } from "@/lib/docx";
import { entradasZip, leerEntrada, rangoRemoto, type EntradaZip } from "@/lib/zip";
import { archivoIgnorado, leerDescripcion, PLANTILLA_BASE, tituloDeArchivo, type PlantillaCargo } from "@/lib/cargos";
import { llaveUnidad, normalizar, parecidoLlaves, resolutorUnidades } from "@/lib/unidades";

/** Una descripción por importar: un archivo suelto del proyecto o una entrada dentro de un .zip. */
export type ItemImport = { documento_id: string; archivo: string; etiqueta: string };
export type ResultadoItem = { archivo: string; ok: boolean; titulo?: string; error?: string };

const FUENTE_BANDEJA = "Descripciones de cargo";
const LEGIBLE = /\.(pdf|docx)$/i;
const esZip = (n: string) => /\.zip$/i.test(n);

type Doc = { id: string; titulo: string; nombre_archivo: string; archivo_path: string };

async function fuente(s: SupabaseClient, path: string) {
  const { data, error } = await s.storage.from("documentos").createSignedUrl(path, 600);
  if (error || !data) throw new Error("No se pudo abrir el archivo en el almacenamiento.");
  return rangoRemoto(data.signedUrl);
}

async function documentos(s: SupabaseClient, proyectoId: string, ids: string[]) {
  const { data, error } = await s.schema("evidencia").from("documento").select("id, titulo, nombre_archivo, archivo_path").eq("proyecto_id", proyectoId).in("id", ids);
  if (error) throw new Error(error.message);
  return (data ?? []) as Doc[];
}

/** Lista lo que hay por leer en los documentos elegidos (abre solo el índice de cada zip) y marca lo ya importado. */
export async function listarItems(s: SupabaseClient, proyectoId: string, ids: string[]) {
  const docs = await documentos(s, proyectoId, ids);
  const items: ItemImport[] = [];
  const avisos: string[] = [];
  // Todos los índices a la vez (cada zip son tres lecturas cortas); el orden de la lista sigue al de los documentos.
  const porDoc = await Promise.all(docs.map(async (d) => {
    const its: ItemImport[] = [];
    if (esZip(d.nombre_archivo)) {
      try {
        const entradas = await entradasZip(await fuente(s, d.archivo_path));
        const sirven = entradas.filter((e) => LEGIBLE.test(e.nombre) && !archivoIgnorado(e.nombre));
        const otros = entradas.length - sirven.length;
        if (otros) avisos.push(`${d.titulo}: ${otros} archivo(s) que no son PDF ni Word, o temporales, se omiten.`);
        for (const e of sirven) its.push({ documento_id: d.id, archivo: e.nombre, etiqueta: `${d.titulo} › ${e.nombre}` });
      } catch (e) { avisos.push(`${d.titulo}: ${(e as Error).message}`); }
    } else if (LEGIBLE.test(d.nombre_archivo)) {
      its.push({ documento_id: d.id, archivo: d.nombre_archivo, etiqueta: d.titulo });
    } else avisos.push(`${d.titulo}: no es PDF, Word ni ZIP.`);
    return its;
  }));
  items.push(...porDoc.flat());
  const { data: ya } = await s.schema("org").from("cargo").select("documento_id, archivo").eq("proyecto_id", proyectoId).in("documento_id", ids);
  const hechos = new Set((ya ?? []).map((c) => `${c.documento_id}|${c.archivo}`));
  return { items: items.map((i) => ({ ...i, importado: hechos.has(`${i.documento_id}|${i.archivo}`) })), avisos };
}

async function textoDe(buf: Buffer, nombre: string) {
  if (/\.docx$/i.test(nombre)) return textoDeDocx(buf);
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(buf));
  const { text } = await extractText(pdf, { mergePages: false });
  return text.join("\n");
}

/** Plantilla de lectura del proyecto (la primera guardada) o la base genérica. */
export async function plantillaDe(s: SupabaseClient, proyectoId: string, id?: string | null) {
  let q = s.schema("org").from("plantilla_importacion").select("id, nombre, config").eq("proyecto_id", proyectoId).eq("tipo", "descripcion_cargo");
  if (id) q = q.eq("id", id);
  const { data } = await q.order("creado_en").limit(1).maybeSingle();
  const cfg = data?.config as PlantillaCargo | undefined;
  return { id: data?.id ?? null, nombre: data?.nombre ?? "Plantilla base", plantilla: cfg?.campos?.length ? { campos: cfg.campos, ignorar: cfg.ignorar ?? [] } : PLANTILLA_BASE };
}

/** Lee un lote de descripciones y las guarda (sin unidad: el cruce con el catálogo va al final, de una vez). */
export async function importarItems(s: SupabaseClient, proyectoId: string, plantilla: PlantillaCargo, items: ItemImport[]) {
  const docs = new Map((await documentos(s, proyectoId, [...new Set(items.map((i) => i.documento_id))])).map((d) => [d.id, d]));
  const indices = new Map<string, { f: Awaited<ReturnType<typeof fuente>>; e: Map<string, EntradaZip> }>();
  const resultados: ResultadoItem[] = [];
  const filas: Record<string, unknown>[] = [];
  await Promise.all(items.map(async (it) => {
    const d = docs.get(it.documento_id);
    if (!d) { resultados.push({ archivo: it.etiqueta, ok: false, error: "Documento no encontrado." }); return; }
    try {
      let buf: Buffer;
      if (esZip(d.nombre_archivo)) {
        if (!indices.has(d.id)) {
          const f = await fuente(s, d.archivo_path);
          indices.set(d.id, { f, e: new Map((await entradasZip(f)).map((e) => [e.nombre, e])) });
        }
        const z = indices.get(d.id)!;
        const e = z.e.get(it.archivo);
        if (!e) throw new Error("El archivo ya no está dentro del zip.");
        buf = await leerEntrada(z.f, e);
      } else {
        const { data, error } = await s.storage.from("documentos").download(d.archivo_path);
        if (error || !data) throw new Error("No se pudo descargar.");
        buf = Buffer.from(await data.arrayBuffer());
      }
      const texto = await textoDe(buf, it.archivo);
      if (texto.replace(/\s/g, "").length < 40) throw new Error("No tiene texto legible (¿es un escaneo?).");
      const c = leerDescripcion(texto, plantilla);
      const titulo = (c.titulo ?? tituloDeArchivo(it.archivo)).slice(0, 300);
      filas.push({
        proyecto_id: proyectoId, documento_id: d.id, archivo: it.archivo, titulo,
        ubicacion_texto: c.ubicacion, coordinacion_texto: c.coordinacion, reporta_a_texto: c.reporta_a, supervisa_texto: c.supervisa,
        proposito: c.proposito, funciones: c.funciones, comunes: c.comunes, resultados: c.resultados, naturaleza: c.naturaleza,
        perfil: c.perfil, otros: c.otros, texto: c.texto, huella: c.huella,
      });
      resultados.push({ archivo: it.etiqueta, ok: true, titulo });
    } catch (e) {
      resultados.push({ archivo: it.etiqueta, ok: false, error: (e as Error).message.slice(0, 200) });
    }
  }));
  if (filas.length) {
    const { error } = await s.schema("org").from("cargo").upsert(filas, { onConflict: "proyecto_id,documento_id,archivo" });
    if (error) {
      for (const r of resultados) if (r.ok) { r.ok = false; r.error = error.message; }
    }
  }
  return resultados;
}

type CargoCruce = {
  id: string; titulo: string; unidad_id: string | null; reporta_a_id: string | null; ubicacion_texto: string | null;
  reporta_a_texto: string | null; archivo: string; documento_id: string | null; unidad_fijada: boolean; reporta_fijado: boolean;
  coordinacion_texto: string | null;
};

/**
 * Cruza todos los cargos con el catálogo: unidad (por la ruta que trae el documento y, si no, por las carpetas del zip)
 * y cargo superior (por el título que dice «Reporta a»). Lo que no reconoce va a la bandeja de nombres, con sugerencia.
 * Lo corregido a mano (unidad_fijada / reporta_fijado) no se toca.
 */
export async function cruzarCargos(s: SupabaseClient, proyectoId: string) {
  const org = s.schema("org");
  const [{ data: us }, { data: als }, { data: cs }, { data: docs }] = await Promise.all([
    org.from("unidad").select("id, nombre, padre_id, activa").eq("proyecto_id", proyectoId),
    org.from("alias").select("unidad_id, texto").eq("proyecto_id", proyectoId),
    org.from("cargo").select("id, titulo, unidad_id, reporta_a_id, ubicacion_texto, reporta_a_texto, archivo, documento_id, unidad_fijada, reporta_fijado, coordinacion_texto").eq("proyecto_id", proyectoId).neq("estado", "descartado").limit(5000),
    s.schema("evidencia").from("documento").select("id, titulo").eq("proyecto_id", proyectoId),
  ]);
  const unidades = us ?? [];
  const r = resolutorUnidades(unidades, als ?? []);
  const padre = new Map(unidades.map((u) => [u.id, u.padre_id as string | null]));
  const tituloDoc = new Map((docs ?? []).map((d) => [d.id, d.titulo as string]));
  const ancestrosDe = (id: string) => { const out: string[] = []; let cur: string | null = padre.get(id) ?? null, n = 0; while (cur && n++ < 30) { out.push(cur); cur = padre.get(cur) ?? null; } return out; };
  const cargos = (cs ?? []) as CargoCruce[];

  const sinReconocer = new Map<string, { texto: string; veces: number }>();
  const unidadDe = new Map<string, string | null>();
  for (const c of cargos) {
    if (c.unidad_fijada) { unidadDe.set(c.id, c.unidad_id); continue; }
    // Se parte por «/» con espacio a algún lado, «›», «>» o «|»: «LC/FT/FPADM» o «N/A» no se parten.
    const ruta = (c.ubicacion_texto ?? "").split(/\s+\/\s*|\s*\/\s+|\s*[›>|]\s*/).map((x) => x.replace(/[.;,\s]+$/g, "").trim()).filter((x) => x.length > 2);
    const carpetas = c.archivo.split("/").slice(0, -1).filter(Boolean);
    const zip = c.documento_id ? tituloDoc.get(c.documento_id) : undefined;
    // De lo más específico a lo más general, alternando lo que dice el documento y dónde estaba guardado.
    const orden: string[] = [];
    for (let i = 0; i < Math.max(ruta.length, carpetas.length); i++) {
      if (ruta[ruta.length - 1 - i]) orden.push(ruta[ruta.length - 1 - i]);
      if (carpetas[carpetas.length - 1 - i]) orden.push(carpetas[carpetas.length - 1 - i]);
    }
    if (zip) orden.push(zip);
    let id = orden.map((t) => r.exacta(t)).find(Boolean) ?? null;
    // El campo «Coordinación» afina la unidad: suele venir sin la palabra («Redes»), así que se prueba también con ella,
    // y se prefiere una que cuelgue de la unidad de la ruta.
    const coord = (c.coordinacion_texto ?? "").replace(/\s+(reporta a|reportes|directos|indirectos)\s*:.*$/i, "").replace(/[.;,\s]+$/g, "").trim();
    if (coord.length > 2) {
      const ki = llaveUnidad(coord), yaDice = ki.startsWith("coordinacion");
      const conPalabra = yaDice ? coord : `Coordinación ${coord}`, kc = llaveUnidad(conPalabra);
      const cands = [...new Set([r.exacta(coord), r.exacta(conPalabra)].filter((x): x is string => !!x))]
        .filter((x) => x !== id && (!id || ancestrosDe(x).includes(id)));
      let afin = cands.length === 1 ? cands[0] : null;
      if (!afin && id) {
        // Parecido, solo entre las dependientes directas de la unidad de la ruta.
        const hijas = unidades.filter((u) => u.padre_id === id).map((u) => ({ id: u.id, p: Math.max(parecidoLlaves(ki, llaveUnidad(u.nombre)), parecidoLlaves(kc, llaveUnidad(u.nombre))) }))
          .filter((x) => x.p >= 0.85).sort((a, b) => b.p - a.p);
        if (hijas.length && (hijas.length === 1 || hijas[0].p > hijas[1].p)) afin = hijas[0].id;
      }
      if (afin) id = afin;
      else if (id && unidades.some((u) => u.padre_id === id)) {
        const k = normalizar(conPalabra);
        const ya = sinReconocer.get(k);
        sinReconocer.set(k, { texto: ya?.texto ?? conPalabra, veces: (ya?.veces ?? 0) + 1 });
      }
    }
    unidadDe.set(c.id, id);
    const especifica = ruta[ruta.length - 1];
    if (especifica && !r.exacta(especifica)) {
      const k = normalizar(especifica);
      const ya = sinReconocer.get(k);
      sinReconocer.set(k, { texto: ya?.texto ?? especifica, veces: (ya?.veces ?? 0) + 1 });
    }
  }

  // Cargo superior: mismo título (llave) que «Reporta a», prefiriendo la misma unidad o una superior.
  const porTitulo = new Map<string, CargoCruce[]>();
  for (const c of cargos) {
    const k = llaveUnidad(c.titulo);
    porTitulo.set(k, [...(porTitulo.get(k) ?? []), c]);
  }
  const ancestros = (id: string | null) => {
    const out: string[] = [];
    let cur = id, n = 0;
    while (cur && n++ < 30) { out.push(cur); cur = padre.get(cur) ?? null; }
    return out;
  };
  const limpio = (t: string) => t.replace(/\s+(reportes|directos|indirectos)\s*:.*$/i, "").replace(/[.;,\s]+$/g, "").trim();

  // 1) Título idéntico (por llave), prefiriendo la misma unidad o una superior.
  const exacto = new Map<string, string>();
  for (const c of cargos) {
    if (c.reporta_fijado || !c.reporta_a_texto) continue;
    const cand = (porTitulo.get(llaveUnidad(limpio(c.reporta_a_texto))) ?? []).filter((x) => x.id !== c.id);
    if (cand.length === 1) exacto.set(c.id, cand[0].id);
    else if (cand.length > 1) {
      const cadena = ancestros(unidadDe.get(c.id) ?? null);
      const rank = (x: CargoCruce) => { const i = cadena.indexOf(unidadDe.get(x.id) ?? ""); return i < 0 ? 99 : i; };
      const orden = [...cand].sort((a, b) => rank(a) - rank(b));
      if (rank(orden[0]) < 99 && rank(orden[0]) < rank(orden[1])) exacto.set(c.id, orden[0].id);
    }
  }
  // Titular de cada unidad: el cargo de la unidad al que más cargos de la misma unidad reportan (paso 1).
  const titular = new Map<string, string | null>();
  {
    const subs = new Map<string, number>();
    for (const [de, a] of exacto) if (unidadDe.get(de) && unidadDe.get(de) === unidadDe.get(a)) subs.set(a, (subs.get(a) ?? 0) + 1);
    const porUnidad = new Map<string, CargoCruce[]>();
    for (const c of cargos) { const u = unidadDe.get(c.id); if (u) porUnidad.set(u, [...(porUnidad.get(u) ?? []), c]); }
    for (const [u, cs2] of porUnidad) {
      const orden = [...cs2].sort((a, b) => (subs.get(b.id) ?? 0) - (subs.get(a.id) ?? 0));
      const top = orden[0], seg = orden[1];
      if (cs2.length === 1) titular.set(u, top.id);
      else titular.set(u, (subs.get(top.id) ?? 0) > (seg ? subs.get(seg.id) ?? 0 : 0) ? top.id : null);
    }
  }

  const cambios: { id: string; unidad_id: string | null; reporta_a_id: string | null }[] = [];
  let conSuperior = 0;
  for (const c of cargos) {
    const u = unidadDe.get(c.id) ?? null;
    let sup: string | null = c.reporta_fijado ? c.reporta_a_id : exacto.get(c.id) ?? null;
    if (!c.reporta_fijado && !sup && c.reporta_a_texto) {
      const t = limpio(c.reporta_a_texto);
      // 2) «Reporta a» nombra una unidad («Gerencia de Seguridad»): su titular.
      const uSup = r.exacta(t);
      const tit = uSup ? titular.get(uSup) : null;
      if (tit && tit !== c.id) sup = tit;
      else {
        // 3) Título parecido, solo entre cargos de su propia línea (su unidad y las superiores).
        const cadena = new Set(ancestros(u));
        const k = llaveUnidad(t);
        let mejor: { id: string; p: number } | null = null, empate = false;
        for (const x of cargos) {
          if (x.id === c.id || !cadena.has(unidadDe.get(x.id) ?? "")) continue;
          const p = parecidoLlaves(k, llaveUnidad(x.titulo));
          if (p >= 0.8 && (!mejor || p > mejor.p)) { mejor = { id: x.id, p }; empate = false; }
          else if (mejor && p === mejor.p) empate = true;
        }
        if (mejor && !empate) sup = mejor.id;
      }
    }
    if (sup) conSuperior++;
    if (u !== c.unidad_id || sup !== c.reporta_a_id) cambios.push({ id: c.id, unidad_id: u, reporta_a_id: sup });
  }
  let actualizados = 0;
  for (let i = 0; i < cambios.length; i += 500) {
    const { data, error } = await org.rpc("aplicar_cruce", { p_proyecto: proyectoId, p_cambios: cambios.slice(i, i + 500) });
    if (error) throw new Error(error.message);
    actualizados += (data as number) ?? 0;
  }

  // Bandeja: los nombres específicos sin reconocer, con cuántos cargos los traen y la unidad más parecida.
  if (sinReconocer.size) {
    const { data: hay } = await org.from("alias_pendiente").select("id, normalizado, estado").eq("proyecto_id", proyectoId).in("normalizado", [...sinReconocer.keys()]);
    const existentes = new Map((hay ?? []).map((p) => [p.normalizado, p]));
    const nuevos: Record<string, unknown>[] = [];
    for (const [k, v] of sinReconocer) {
      const sug = r.sugerir(v.texto);
      const p = existentes.get(k);
      if (!p) nuevos.push({ proyecto_id: proyectoId, texto: v.texto.slice(0, 300), fuente: FUENTE_BANDEJA, veces: v.veces, sugerida_id: sug?.id ?? null });
      else if (p.estado === "pendiente") await org.from("alias_pendiente").update({ veces: v.veces, sugerida_id: sug?.id ?? null }).eq("id", p.id);
    }
    if (nuevos.length) await org.from("alias_pendiente").insert(nuevos);
  }
  // Lo que un cruce anterior dejó en la bandeja y ya no aparece (se corrigió el documento o la plantilla) sale de ella.
  {
    const { data: viejos } = await org.from("alias_pendiente").select("id, normalizado").eq("proyecto_id", proyectoId).eq("estado", "pendiente").eq("fuente", FUENTE_BANDEJA);
    const sobran = (viejos ?? []).filter((p) => !sinReconocer.has(p.normalizado)).map((p) => p.id);
    if (sobran.length) await org.from("alias_pendiente").delete().in("id", sobran);
  }
  const conUnidad = cargos.filter((c) => unidadDe.get(c.id)).length;
  return { cargos: cargos.length, conUnidad, conSuperior, actualizados, sinReconocer: sinReconocer.size };
}
