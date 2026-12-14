import type { SupabaseClient } from "@supabase/supabase-js";
import { filaEncabezado, leerTabla, textoCelda, type Hoja } from "@/lib/tabla";
import { llaveUnidad, normalizar, parecidoLlaves, resolutorUnidades, unidadDeCargo } from "@/lib/unidades";
import type { CampoProceso, ConfigProcesos, HojaProcesos, VistaProcesos } from "@/lib/procesos-campos";

export * from "@/lib/procesos-campos";

/**
 * Procesos: cada fuente (inventario en Excel, mapa pasado a lista…) se guarda como su propio árbol de
 * macroproceso → proceso → subproceso. Las fuentes se comparan, no se mezclan; la que «manda» es la base de la matriz.
 */
const FUENTE_BANDEJA = "Procesos";
const TABLA = /\.(xlsx|xlsm|csv)$/i;
const MAX_BYTES = 15 * 1_048_576;

export type Nodo = { nivel: 0 | 1 | 2; nombre: string; llave: string; tipo: string | null; dueno: string | null; ejecutor: string | null; descripcion: string | null; fila: number | null; hijos: Nodo[] };
type Fila = { ruta: string[]; tipo: string | null; dueno: string | null; ejecutor: string | null; descripcion: string | null; fila: number | null };

const limpio = (t: string | null | undefined) => (t ?? "").replace(/\s+/g, " ").trim();
/** Llave de un nombre de proceso: la de las unidades, separando además palabras pegadas («GestiónTecnológica»). */
export const llaveProceso = (t: string) => { const x = t.replace(/(\p{Ll})(\p{Lu})/gu, "$1 $2"); return llaveUnidad(x) || normalizar(x); };
// Filas de resumen al pie de una tabla: «TOTALES», o «19 macroprocesos», que además sirven de total de control.
const TOTAL = /^(sub)?totales?:?$/i;
const CONTROL = /^(\d+)\s+(macro ?procesos?|procesos?|sub ?procesos?)$/i;

// ── Lectura ───────────────────────────────────────────────────────────────────────────────────

const SUGERENCIAS: [RegExp, CampoProceso][] = [
  [/macro/, "macro"], [/sub ?proceso|procedimiento|actividad/, "subproceso"], [/^procesos?\b|^nombre del proceso/, "proceso"],
  [/tipo|categor|banda|clasific|naturaleza/, "tipo"], [/due|respons|lider|propietari/, "dueno"], [/ejecut|realiza/, "ejecutor"],
  [/descrip|alcance|objetivo|proposito/, "descripcion"],
];

/** Paso 1 del importador: hojas con su encabezado y la sugerencia de qué es cada columna. */
export function hojasProcesos(hojas: Hoja[], filaFija: number | null): HojaProcesos[] {
  return hojas.map((h) => {
    const e = filaFija ? Math.max(0, filaFija - 1) : filaEncabezado(h.filas);
    const cab = h.filas[e] ?? [];
    const datos = h.filas.slice(e + 1).filter((f) => f.some((v) => v !== null));
    const ancho = Math.max(cab.length, ...datos.slice(0, 200).map((f) => f.length), 0);
    const usados = new Set<string>();
    const columnas: HojaProcesos["columnas"] = [];
    for (let i = 0; i < ancho; i++) {
      const vals = datos.map((f) => f[i] ?? null).filter((v) => v !== null);
      const encabezado = textoCelda(cab[i] ?? null);
      if (!encabezado && !vals.length) continue;
      const n = normalizar(encabezado);
      let sugerido: CampoProceso | "" = SUGERENCIAS.find(([re, c]) => re.test(n) && !usados.has(c))?.[1] ?? "";
      if (sugerido) usados.add(sugerido);
      if (!vals.length) sugerido = "";
      columnas.push({ indice: i, encabezado, muestra: [...new Set(vals.slice(0, 40).map(textoCelda))].slice(0, 3), sugerido });
    }
    return { nombre: h.nombre, oculta: h.oculta, filaEncabezado: e + 1, filas: datos.length, columnas };
  });
}

/** Aplica el mapeo a la hoja: una fila por elemento, con su ruta de 1 a 3 niveles. */
function filasDeTabla(h: Hoja, cfg: ConfigProcesos) {
  const e = cfg.fila_encabezado ? cfg.fila_encabezado - 1 : filaEncabezado(h.filas);
  const cab = (h.filas[e] ?? []).map((v) => normalizar(textoCelda(v)));
  // Por encabezado primero (el archivo puede traer una columna de más); si no, por posición.
  const col = (campo: CampoProceso) => {
    const c = cfg.columnas.find((x) => x.campo === campo);
    if (!c) return -1;
    const porNombre = c.encabezado ? cab.indexOf(normalizar(c.encabezado)) : -1;
    return porNombre >= 0 ? porNombre : c.indice;
  };
  const idx = { macro: col("macro"), proceso: col("proceso"), subproceso: col("subproceso"), tipo: col("tipo"), dueno: col("dueno"), ejecutor: col("ejecutor"), descripcion: col("descripcion") };
  const niveles = [idx.macro, idx.proceso, idx.subproceso];
  if (niveles.every((i) => i < 0)) throw new Error("Marca al menos una columna de macroproceso, proceso o subproceso.");
  const filas: Fila[] = [];
  const arriba: string[] = ["", "", ""];
  const control: (number | null)[] = [null, null, null];
  let saltadas = 0;
  for (let r = e + 1; r < h.filas.length; r++) {
    const f = h.filas[r] ?? [];
    const v = (i: number) => (i >= 0 ? limpio(textoCelda(f[i] ?? null)) : "");
    const ruta = niveles.map(v);
    if (!ruta.some(Boolean)) { if (f.some((x) => x !== null)) saltadas++; continue; }
    const celdas = f.map((x) => limpio(textoCelda(x ?? null))).filter(Boolean);
    if (celdas.some((x) => TOTAL.test(x) || CONTROL.test(x))) {
      for (const x of celdas) { const m = CONTROL.exec(x); if (m) control[/^macro/i.test(m[2]) ? 0 : /^sub/i.test(m[2]) ? 2 : 1] = Number(m[1]); }
      saltadas++;
      continue;
    }
    // Celdas combinadas: lo vacío por encima del nivel más profundo con valor hereda de la fila anterior.
    const hondo = ruta.reduce((m, x, i) => (x ? i : m), -1);
    for (let i = 0; i < 3; i++) {
      if (niveles[i] < 0) continue;
      if (ruta[i]) { if (ruta[i] !== arriba[i]) for (let j = i + 1; j < 3; j++) arriba[j] = ""; arriba[i] = ruta[i]; }
      else if (cfg.rellenar && i < hondo) ruta[i] = arriba[i];
    }
    const camino = ruta.filter((x, i) => niveles[i] >= 0 && x);
    if (ruta.some((x, i) => niveles[i] >= 0 && i < hondo && !x)) { saltadas++; continue; } // nivel intermedio vacío sin rellenar
    filas.push({ ruta: camino, tipo: v(idx.tipo) || null, dueno: v(idx.dueno) || null, ejecutor: v(idx.ejecutor) || null, descripcion: v(idx.descripcion) || null, fila: r + 1 });
  }
  return { filas, saltadas, control };
}

/**
 * Lista pegada (para fuentes que no son tabla, como un mapa en PDF): una línea por elemento,
 * «Macroproceso > Proceso > Subproceso | tipo | dueño | ejecutor». Basta escribir la ruta completa en cada línea.
 */
export function filasDeLista(texto: string) {
  const filas: Fila[] = [];
  let saltadas = 0;
  texto.split(/\r?\n/).forEach((linea, i) => {
    const [ruta, tipo, dueno, ejecutor] = linea.split("|").map(limpio);
    const partes = (ruta ?? "").split(/\s*(?:>|›|»)\s*/).map(limpio).filter(Boolean);
    if (!partes.length) return;
    if (partes.length > 3) { saltadas++; return; }
    filas.push({ ruta: partes, tipo: tipo || null, dueno: dueno || null, ejecutor: ejecutor || null, descripcion: null, fila: i + 1 });
  });
  return { filas, saltadas, control: [null, null, null] as (number | null)[] };
}

/** Arma el árbol: el mismo nombre bajo el mismo padre es un solo elemento (lo repetido se cuenta). */
function armar(filas: Fila[]) {
  const raiz: Nodo[] = [];
  let repetidos = 0;
  for (const f of filas) {
    let nivel = raiz;
    f.ruta.forEach((nombre, i) => {
      const llave = llaveProceso(nombre);
      let n = nivel.find((x) => x.llave === llave);
      const hoja = i === f.ruta.length - 1;
      if (!n) {
        n = { nivel: i as 0 | 1 | 2, nombre: nombre.slice(0, 400), llave, tipo: null, dueno: null, ejecutor: null, descripcion: null, fila: f.fila, hijos: [] };
        nivel.push(n);
      } else if (hoja) repetidos++;
      if (hoja) {
        n.tipo ??= f.tipo; n.dueno ??= f.dueno; n.ejecutor ??= f.ejecutor; n.descripcion ??= f.descripcion;
      }
      nivel = n.hijos;
    });
  }
  return { raiz, repetidos };
}


async function catalogo(s: SupabaseClient, proyectoId: string) {
  const org = s.schema("org");
  const [{ data: us }, { data: als }] = await Promise.all([
    org.from("unidad").select("id, nombre, padre_id, activa").eq("proyecto_id", proyectoId),
    org.from("alias").select("unidad_id, texto").eq("proyecto_id", proyectoId),
  ]);
  const r = resolutorUnidades(us ?? [], als ?? []);
  // El dueño suele venir como cargo («Gerente de Tesorería») o como unidad («VP Tesorería»).
  const unidad = (t: string) => r.exacta(t) ?? (unidadDeCargo(t) ? r.exacta(unidadDeCargo(t)!) : null);
  return { unidades: (us ?? []) as { id: string; nombre: string; padre_id: string | null; activa: boolean }[], r, unidad };
}

async function hojasDe(s: SupabaseClient, proyectoId: string, documentoId: string) {
  const { data: doc } = await s.schema("evidencia").from("documento").select("id, titulo, nombre_archivo, archivo_path, tamano").eq("proyecto_id", proyectoId).eq("id", documentoId).maybeSingle();
  if (!doc) throw new Error("Documento no encontrado.");
  if (!TABLA.test(doc.nombre_archivo)) throw new Error(/\.xls$/i.test(doc.nombre_archivo) ? "Formato .xls antiguo: ábrelo en Excel, guárdalo como .xlsx y vuelve a subirlo." : "Solo se leen tablas en .xlsx o .csv.");
  if ((doc.tamano ?? 0) > MAX_BYTES) throw new Error("El archivo pasa de 15 MB.");
  const { data, error } = await s.storage.from("documentos").download(doc.archivo_path);
  if (error || !data) throw new Error("No se pudo descargar el archivo.");
  return { doc: doc as { id: string; titulo: string }, hojas: await leerTabla(Buffer.from(await data.arrayBuffer()), doc.nombre_archivo) };
}

export async function abrirTablaProcesos(s: SupabaseClient, proyectoId: string, documentoId: string, filaFija: number | null) {
  const { doc, hojas } = await hojasDe(s, proyectoId, documentoId);
  return { documento: doc, hojas: hojasProcesos(hojas, filaFija) };
}

function vista(raiz: Nodo[], repetidos: number, saltadas: number, control: (number | null)[], cat: Awaited<ReturnType<typeof catalogo>>): VistaProcesos {
  const niveles: [number, number, number] = [0, 0, 0];
  const sin = new Map<string, { texto: string; veces: number }>();
  let reconocidos = 0;
  const nombre = new Map(cat.unidades.map((u) => [u.id, u.nombre]));
  const muestra: VistaProcesos["muestra"] = [];
  const ruta: string[] = [];
  const ir = (ns: Nodo[]) => {
    for (const n of ns) {
      niveles[n.nivel]++;
      ruta[n.nivel] = n.nombre;
      const u = n.dueno ? cat.unidad(n.dueno) : null;
      if (n.dueno) { if (u) reconocidos++; else { const k = normalizar(n.dueno); sin.set(k, { texto: sin.get(k)?.texto ?? n.dueno, veces: (sin.get(k)?.veces ?? 0) + 1 }); } }
      if (!n.hijos.length && muestra.length < 25) muestra.push({ ruta: ruta.slice(0, n.nivel + 1).join(" › "), tipo: n.tipo, dueno: n.dueno, unidad: u ? nombre.get(u) ?? null : null });
      ir(n.hijos);
    }
  };
  ir(raiz);
  return { niveles, control, repetidos, saltadas, duenos: { reconocidos, sinReconocer: [...sin.values()].sort((a, b) => b.veces - a.veces).slice(0, 40) }, muestra };
}

export async function leerFuente(s: SupabaseClient, proyectoId: string, entrada: { tipo: "tabla"; documentoId: string; cfg: ConfigProcesos } | { tipo: "lista"; texto: string }) {
  let filas: Fila[], saltadas: number, control: (number | null)[];
  if (entrada.tipo === "tabla") {
    const { hojas } = await hojasDe(s, proyectoId, entrada.documentoId);
    const h = hojas.find((x) => x.nombre === entrada.cfg.hoja);
    if (!h) throw new Error("La hoja ya no está en el archivo.");
    ({ filas, saltadas, control } = filasDeTabla(h, entrada.cfg));
  } else ({ filas, saltadas, control } = filasDeLista(entrada.texto));
  if (!filas.length) throw new Error("No se encontró ningún proceso con ese mapeo.");
  const { raiz, repetidos } = armar(filas);
  const cat = await catalogo(s, proyectoId);
  return { raiz, vista: vista(raiz, repetidos, saltadas, control, cat), filas: filas.length };
}

// ── Guardado ──────────────────────────────────────────────────────────────────────────────────

type ProcesoR = { id: string; fuente_id: string; padre_id: string | null; nivel: number; codigo: string; nombre: string; llave: string; tipo: string | null; dueno_texto: string | null; dueno_unidad_id: string | null; dueno_fijado: boolean; ejecutor_texto: string | null; orden: number };

async function procesosDe(s: SupabaseClient, proyectoId: string, fuenteId?: string) {
  const out: ProcesoR[] = [];
  for (let desde = 0; desde < 20_000; desde += 1000) {
    let q = s.schema("procesos").from("proceso").select("id, fuente_id, padre_id, nivel, codigo, nombre, llave, tipo, dueno_texto, dueno_unidad_id, dueno_fijado, ejecutor_texto, orden").eq("proyecto_id", proyectoId);
    if (fuenteId) q = q.eq("fuente_id", fuenteId);
    const { data } = await q.order("id").range(desde, desde + 999);
    out.push(...((data ?? []) as ProcesoR[]));
    if ((data ?? []).length < 1000) break;
  }
  return out;
}

/**
 * Guarda el árbol de una fuente. Lo que ya existía con el mismo nombre bajo el mismo padre conserva su id
 * (y con él lo decidido en la matriz); lo que ya no viene se elimina.
 */
export async function guardarArbol(s: SupabaseClient, proyectoId: string, fuenteId: string, raiz: Nodo[]) {
  const pr = s.schema("procesos");
  const viejos = await procesosDe(s, proyectoId, fuenteId);
  const porClave = new Map(viejos.map((p) => [`${p.padre_id ?? ""}|${p.llave}`, p]));
  const vistos = new Set<string>();
  const porNivel: Record<string, unknown>[][] = [[], [], []];
  const ir = (ns: Nodo[], padreId: string | null, prefijo: string) => {
    ns.forEach((n, i) => {
      const codigo = prefijo ? `${prefijo}.${i + 1}` : String(i + 1);
      const ya = porClave.get(`${padreId ?? ""}|${n.llave}`);
      const id = ya?.id ?? crypto.randomUUID();
      vistos.add(id);
      porNivel[n.nivel].push({
        id, proyecto_id: proyectoId, fuente_id: fuenteId, padre_id: padreId, nivel: n.nivel, codigo, nombre: n.nombre, llave: n.llave,
        tipo: n.tipo, dueno_texto: n.dueno, ejecutor_texto: n.ejecutor, descripcion: n.descripcion, fila: n.fila, orden: i,
      });
      ir(n.hijos, id, codigo);
    });
  };
  ir(raiz, null, "");
  const sobran = viejos.filter((p) => !vistos.has(p.id)).map((p) => p.id);
  for (let i = 0; i < sobran.length; i += 200) {
    const { error } = await pr.from("proceso").delete().in("id", sobran.slice(i, i + 200));
    if (error) throw new Error(error.message);
  }
  // Por niveles, para que el padre exista antes que sus hijos.
  for (const filas of porNivel) for (let i = 0; i < filas.length; i += 500) {
    const { error } = await pr.from("proceso").upsert(filas.slice(i, i + 500), { onConflict: "id" });
    if (error) throw new Error(error.message);
  }
  return { nuevos: porNivel.flat().filter((f) => !viejos.some((v) => v.id === f.id)).length, eliminados: sobran.length, total: vistos.size };
}

// ── Cruce con el catálogo ─────────────────────────────────────────────────────────────────────

/**
 * Re-resuelve el dueño de cada proceso contra el catálogo (respeta lo fijado a mano), deja en la bandeja los
 * nombres que no reconoce y registra como asignación confirmada el ejecutor que declara la propia fuente.
 */
export async function cruzarProcesos(s: SupabaseClient, proyectoId: string) {
  const pr = s.schema("procesos");
  const org = s.schema("org");
  const [ps, cat] = await Promise.all([procesosDe(s, proyectoId), catalogo(s, proyectoId)]);
  const cambios: { id: string; unidad_id: string | null }[] = [];
  const sinRec = new Map<string, { texto: string; veces: number }>();
  const anotar = (t: string) => { const k = normalizar(t); sinRec.set(k, { texto: sinRec.get(k)?.texto ?? t, veces: (sinRec.get(k)?.veces ?? 0) + 1 }); };
  let conDueno = 0;
  for (const p of ps) {
    if (p.dueno_fijado) { if (p.dueno_unidad_id) conDueno++; continue; }
    const u = p.dueno_texto ? cat.unidad(p.dueno_texto) : null;
    if (u) conDueno++;
    else if (p.dueno_texto) anotar(p.dueno_texto);
    if (u !== p.dueno_unidad_id) cambios.push({ id: p.id, unidad_id: u });
  }
  let actualizados = 0;
  for (let i = 0; i < cambios.length; i += 500) {
    const { data, error } = await pr.rpc("aplicar_duenos", { p_proyecto: proyectoId, p_cambios: cambios.slice(i, i + 500) });
    if (error) throw new Error(error.message);
    actualizados += (data as number) ?? 0;
  }
  // Ejecutor declarado por la fuente (columna «ejecuta»): entra confirmado; los nombres que no se reconocen van a la bandeja.
  const declarados: Record<string, unknown>[] = [];
  for (const p of ps) for (const t of (p.ejecutor_texto ?? "").split(/\s*[;,/]\s*|\s+y\s+/).map(limpio).filter((x) => x.length > 2)) {
    const u = cat.unidad(t);
    if (u) declarados.push({ proyecto_id: proyectoId, proceso_id: p.id, unidad_id: u, rol: "ejecuta", origen: "fuente", estado: "confirmada" });
    else anotar(t);
  }
  for (let i = 0; i < declarados.length; i += 500) await pr.from("asignacion").upsert(declarados.slice(i, i + 500), { onConflict: "proceso_id,unidad_id,rol", ignoreDuplicates: true });

  const { data: hay } = await org.from("alias_pendiente").select("id, normalizado, estado, fuente").eq("proyecto_id", proyectoId).in("normalizado", [...sinRec.keys()].length ? [...sinRec.keys()] : ["-"]);
  const existentes = new Map((hay ?? []).map((p) => [p.normalizado, p]));
  const nuevos: Record<string, unknown>[] = [];
  for (const [k, v] of sinRec) {
    const sug = cat.r.sugerir(unidadDeCargo(v.texto) ?? v.texto);
    const p = existentes.get(k);
    if (!p) nuevos.push({ proyecto_id: proyectoId, texto: v.texto.slice(0, 300), fuente: FUENTE_BANDEJA, veces: v.veces, sugerida_id: sug?.id ?? null });
    else if (p.estado === "pendiente" && p.fuente === FUENTE_BANDEJA) await org.from("alias_pendiente").update({ veces: v.veces, sugerida_id: sug?.id ?? null }).eq("id", p.id);
  }
  if (nuevos.length) await org.from("alias_pendiente").insert(nuevos);
  const { data: viejos } = await org.from("alias_pendiente").select("id, normalizado").eq("proyecto_id", proyectoId).eq("estado", "pendiente").eq("fuente", FUENTE_BANDEJA);
  const sobran = (viejos ?? []).filter((p) => !sinRec.has(p.normalizado)).map((p) => p.id);
  if (sobran.length) await org.from("alias_pendiente").delete().in("id", sobran);
  return { procesos: ps.filter((p) => p.dueno_texto || p.dueno_fijado).length, conDueno, actualizados, declarados: declarados.length, sinReconocer: sinRec.size };
}

// ── Propuesta de ejecutores por cruce con las descripciones de cargo ──────────────────────────

const VACIAS = new Set("de la del y el los las en para a e al con por su sus o u que se lo como segun sobre entre otros otras otro otra todo todos toda todas cada area areas".split(" "));
/** Raíces de las palabras con contenido: «gestiona», «gestión» y «gestionar» comparten raíz. */
export function raices(t: string) {
  return [...new Set(normalizar(t).split(" ").filter((w) => w.length >= 4 && !VACIAS.has(w) && !/^\d+$/.test(w)).map((w) => w.slice(0, 6)))];
}

type CargoF = { id: string; titulo: string; unidad_id: string | null; proposito: string | null; funciones: string[] | null };
export type Evidencia = { cargo_id: string; titulo: string; texto: string };

/**
 * Para cada elemento sin hijos de la fuente que manda, busca entre las unidades que dependen de su dueño
 * (o en toda la organización si no tiene dueño) la que tiene funciones de cargo más parecidas a su nombre.
 * El parecido pondera cada palabra por lo poco común que es entre todas las funciones. Solo propone: decide el equipo.
 */
export async function sugerirEjecutores(s: SupabaseClient, proyectoId: string, umbral = 0.5) {
  const pr = s.schema("procesos");
  const { data: fuente } = await pr.from("fuente").select("id").eq("proyecto_id", proyectoId).eq("manda", true).maybeSingle();
  if (!fuente) throw new Error("Marca primero qué fuente de procesos manda (normalmente el inventario).");
  const [ps, { data: us }, { data: cs }] = await Promise.all([
    procesosDe(s, proyectoId, fuente.id),
    s.schema("org").from("unidad").select("id, nombre, padre_id, activa").eq("proyecto_id", proyectoId),
    s.schema("org").from("cargo").select("id, titulo, unidad_id, proposito, funciones").eq("proyecto_id", proyectoId).neq("estado", "descartado").limit(5000),
  ]);
  const unidades = (us ?? []).filter((u) => u.activa);
  const hijos = new Map<string, string[]>();
  for (const u of unidades) if (u.padre_id) hijos.set(u.padre_id, [...(hijos.get(u.padre_id) ?? []), u.id]);
  const bajo = (id: string) => { const out = [id]; for (let i = 0; i < out.length && out.length < 2000; i++) out.push(...(hijos.get(out[i]) ?? [])); return out; };

  // Frases de funciones por unidad, con su peso por rareza (idf).
  type Frase = { cargo: CargoF; texto: string; r: Set<string> };
  const frasesDe = new Map<string, Frase[]>();
  const df = new Map<string, number>();
  let total = 0;
  for (const c of (cs ?? []) as CargoF[]) {
    if (!c.unidad_id) continue;
    for (const texto of [...(c.funciones ?? []), ...(c.proposito ? [c.proposito] : [])]) {
      const r = new Set(raices(texto));
      if (!r.size) continue;
      total++;
      for (const w of r) df.set(w, (df.get(w) ?? 0) + 1);
      frasesDe.set(c.unidad_id, [...(frasesDe.get(c.unidad_id) ?? []), { cargo: c, texto, r }]);
    }
  }
  if (!total) throw new Error("Hacen falta descripciones de cargo importadas y ligadas a su unidad.");
  const idf = (w: string) => Math.log((total + 1) / ((df.get(w) ?? 0) + 1));

  const porId = new Map(ps.map((p) => [p.id, p]));
  const conHijos = new Set(ps.map((p) => p.padre_id).filter(Boolean));
  const duenoDe = (p: ProcesoR) => { let cur: ProcesoR | undefined = p, n = 0; while (cur && n++ < 5) { if (cur.dueno_unidad_id) return cur.dueno_unidad_id; cur = cur.padre_id ? porId.get(cur.padre_id) : undefined; } return null; };

  const propuestas: Record<string, unknown>[] = [];
  let conPropuesta = 0;
  const hojas = ps.filter((p) => !conHijos.has(p.id));
  for (const p of hojas) {
    const padre = p.padre_id ? porId.get(p.padre_id) : undefined;
    // El nombre del elemento pesa entero; el de su proceso padre ayuda a desempatar.
    const q = new Map<string, number>();
    for (const w of raices(p.nombre)) q.set(w, 1);
    for (const w of raices(padre?.nombre ?? "")) if (!q.has(w)) q.set(w, 0.35);
    const peso = [...q].reduce((a, [w, k]) => a + k * idf(w), 0);
    if (!peso) continue;
    const dueno = duenoDe(p);
    const candidatas = dueno ? bajo(dueno) : [...frasesDe.keys()];
    const puntajes: { u: string; p: number; ev: Evidencia[] }[] = [];
    for (const u of candidatas) {
      const fr = frasesDe.get(u);
      if (!fr) continue;
      const res = fr.map((f) => ({ f, p: [...q].reduce((a, [w, k]) => a + (f.r.has(w) ? k * idf(w) : 0), 0) / peso })).sort((a, b) => b.p - a.p);
      if (!res[0] || res[0].p < umbral) continue;
      puntajes.push({ u, p: res[0].p, ev: res.filter((x) => x.p >= umbral).slice(0, 3).map((x) => ({ cargo_id: x.f.cargo.id, titulo: x.f.cargo.titulo, texto: x.f.texto.slice(0, 400) })) });
    }
    puntajes.sort((a, b) => b.p - a.p);
    const elegidas = puntajes.filter((x) => x.p >= puntajes[0]?.p * 0.9).slice(0, 3);
    if (elegidas.length) conPropuesta++;
    for (const x of elegidas) propuestas.push({ proyecto_id: proyectoId, proceso_id: p.id, unidad_id: x.u, rol: "ejecuta", origen: "cruce", estado: "propuesta", puntaje: Math.min(1, Math.round(x.p * 100) / 100), evidencia: x.ev });
  }
  // Se rehacen solo las propuestas del cruce que nadie ha decidido; lo confirmado, descartado o propuesto por IA se respeta.
  const ids = hojas.map((p) => p.id);
  for (let i = 0; i < ids.length; i += 200) await pr.from("asignacion").delete().in("proceso_id", ids.slice(i, i + 200)).eq("origen", "cruce").eq("estado", "propuesta");
  for (let i = 0; i < propuestas.length; i += 500) {
    const { error } = await pr.from("asignacion").upsert(propuestas.slice(i, i + 500), { onConflict: "proceso_id,unidad_id,rol", ignoreDuplicates: true });
    if (error) throw new Error(error.message);
  }
  return { elementos: hojas.length, conPropuesta, propuestas: propuestas.length };
}

// ── Comparación entre fuentes ─────────────────────────────────────────────────────────────────

export type ElementoP = { id: string; fuente_id: string; padre_id: string | null; nivel: number; codigo: string; nombre: string; llave: string };
export type Diferencias = {
  soloEnBase: { nivel: number; ruta: string }[];   // está en la fuente que manda y no en la otra
  soloEnOtra: { nivel: number; ruta: string }[];   // está en la otra y no en la que manda
  otroPadre: { nivel: number; nombre: string; base: string; otra: string }[];
  comparados: number[];                             // niveles comparados
};

/**
 * Compara una fuente con la que manda, nivel por nivel. Un nombre se reconoce igual o muy parecido (≥ 0,85),
 * esté donde esté; si cuelga de otro padre se informa aparte. Solo se exigen los hijos de un elemento cuando la
 * otra fuente detalla ese elemento (un mapa que llega a nivel 1 no «pierde» los subprocesos).
 */
export function compararFuentes(base: ElementoP[], otra: ElementoP[]): Diferencias {
  const idx = (xs: ElementoP[]) => {
    const porId = new Map(xs.map((x) => [x.id, x]));
    const ruta = (x: ElementoP) => { const r: string[] = []; let c: ElementoP | undefined = x, n = 0; while (c && n++ < 5) { r.unshift(c.nombre); c = c.padre_id ? porId.get(c.padre_id) : undefined; } return r.join(" › "); };
    const conHijos = new Set(xs.map((x) => x.padre_id).filter(Boolean) as string[]);
    return { porId, ruta, conHijos };
  };
  const A = idx(base), B = idx(otra);
  // Igual o muy parecido; las palabras se comparan por su raíz («Adquirente» ≈ «Adquirencia»).
  const rz = (k: string) => k.split(" ").map((w) => w.slice(0, 6)).join(" ");
  const buscar = (x: ElementoP, en: ElementoP[]) => {
    const igual = en.find((y) => y.llave === x.llave) ?? en.find((y) => rz(y.llave) === rz(x.llave));
    if (igual) return igual;
    let mejor: ElementoP | null = null, p = 0;
    for (const y of en) { const q = Math.min(parecidoLlaves(rz(x.llave), rz(y.llave)), parecidoLlaves(rz(y.llave), rz(x.llave))); if (q >= 0.85 && q > p) { mejor = y; p = q; } }
    return mejor;
  };
  const niveles = [0, 1, 2].filter((n) => otra.some((x) => x.nivel === n) && base.some((x) => x.nivel === n));
  const par = new Map<string, string>(); // id en base → id en otra
  const d: Diferencias = { soloEnBase: [], soloEnOtra: [], otroPadre: [], comparados: niveles };
  for (const n of niveles) {
    const bs = base.filter((x) => x.nivel === n), os = otra.filter((x) => x.nivel === n);
    const usados = new Set<string>();
    for (const x of bs) {
      // Primero entre los hijos de su contraparte («Seguimiento» hay en muchos procesos), luego en todo el nivel.
      const paX = x.padre_id ? par.get(x.padre_id) : null;
      const libres = os.filter((o) => !usados.has(o.id));
      const y = (paX ? buscar(x, libres.filter((o) => o.padre_id === paX)) : null) ?? buscar(x, libres) ?? buscar(x, otra.filter((o) => o.nivel !== n));
      if (y) {
        usados.add(y.id); par.set(x.id, y.id);
        if (y.nivel === n && x.padre_id && paX && y.padre_id !== paX) d.otroPadre.push({ nivel: n, nombre: x.nombre, base: A.ruta(A.porId.get(x.padre_id)!), otra: y.padre_id ? B.ruta(B.porId.get(y.padre_id)!) : "(raíz)" });
        continue;
      }
      // Solo cuenta como faltante si la otra fuente detalla al padre.
      if (n === 0 || (paX && B.conHijos.has(paX))) d.soloEnBase.push({ nivel: n, ruta: A.ruta(x) });
    }
    for (const y of os) if (!usados.has(y.id) && !buscar(y, base)) d.soloEnOtra.push({ nivel: n, ruta: B.ruta(y) });
  }
  return d;
}
