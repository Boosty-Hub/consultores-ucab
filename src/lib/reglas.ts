import type { SupabaseClient } from "@supabase/supabase-js";
import { llaveUnidad, normalizar, type Unidad } from "@/lib/unidades";
import { MEDIDA, formatoValor } from "@/lib/dotacion";
import { compararFuentes, type ElementoP } from "@/lib/procesos";
import { llaveComite } from "@/lib/gobierno";
import { ENTIDADES, type Entidad } from "@/lib/registros-campos";
import { calcularMedida, faltantes, limiteAntiguedad, personasRequeridas } from "@/lib/registros-calculo";

/**
 * Motor de cruces: reglas genéricas que comparan fuentes y producen alertas con su referencia.
 * Ninguna regla conoce a un cliente. Cada proyecto activa las que quiera y ajusta su umbral
 * (core.proyecto.config.reglas_cruce = { clave: { activa, umbral } }).
 * Agregar una regla = agregar una entrada aquí; el resto (bandeja, configuración) la toma sola.
 */
// «registro» y «fuente_registros» llevan en el id la ruta del módulo: «indicadores/<uuid>»; «bloque», «<entregable>/<bloque>».
export type Referencia = { tipo: "unidad" | "entrevista" | "pendiente" | "cargo" | "tabla" | "proceso" | "fuente_procesos" | "comite" | "aprobacion" | "registro" | "fuente_registros" | "entregable" | "bloque" | "hallazgo"; id: string; etiqueta: string };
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

type CargoR = { id: string; titulo: string; unidad_id: string | null; reporta_a_id: string | null; reporta_a_texto: string | null; proposito: string | null; funciones: string[]; huella: string };
async function cargos(c: Ctx) {
  if (!c.cache.has("cargos")) {
    const { data } = await c.s.schema("org").from("cargo").select("id, titulo, unidad_id, reporta_a_id, reporta_a_texto, proposito, funciones, huella").eq("proyecto_id", c.proyectoId).neq("estado", "descartado").limit(5000);
    c.cache.set("cargos", (data ?? []) as CargoR[]);
  }
  return c.cache.get("cargos") as CargoR[];
}
const refCargo = (x: { id: string; titulo: string }): Referencia => ({ tipo: "cargo", id: x.id, etiqueta: x.titulo });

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
type Lectura = { id: string; documento_id: string; hojas: string[]; totales_control: Record<string, number>; titulo: string };
type DatoR = { importacion_id: string; hoja: string; fila: number; periodo: string | null; unidad_id: string | null; unidad_exacta: boolean; cargo_texto: string | null; cargo_id: string | null; medida: string; valor: number };
async function dotacion(c: Ctx) {
  if (!c.cache.has("dotacion")) {
    const org = c.s.schema("org");
    const [{ data: imps }, { data: docs }] = await Promise.all([
      org.from("importacion_tabla").select("id, documento_id, hojas, totales_control").eq("proyecto_id", c.proyectoId),
      c.s.schema("evidencia").from("documento").select("id, titulo").eq("proyecto_id", c.proyectoId),
    ]);
    const titulo = new Map((docs ?? []).map((d) => [d.id, d.titulo as string]));
    const datos: DatoR[] = [];
    if (imps?.length) for (let desde = 0; ; desde += 1000) {
      const { data } = await org.from("dato_dotacion").select("importacion_id, hoja, fila, periodo, unidad_id, unidad_exacta, cargo_texto, cargo_id, medida, valor").eq("proyecto_id", c.proyectoId).order("id").range(desde, desde + 999);
      datos.push(...((data ?? []) as DatoR[]).map((d) => ({ ...d, valor: Number(d.valor) })));
      if ((data ?? []).length < 1000) break;
    }
    const lecturas = (imps ?? []).map((i) => ({ ...i, titulo: titulo.get(i.documento_id) ?? "Tabla" })) as Lectura[];
    c.cache.set("dotacion", { lecturas, datos });
  }
  return c.cache.get("dotacion") as { lecturas: Lectura[]; datos: DatoR[] };
}
const refTabla = (l: Lectura): Referencia => ({ tipo: "tabla", id: l.id, etiqueta: l.hojas.length > 1 ? `${l.titulo} (${l.hojas.length} hojas)` : l.titulo });
const nombreLectura = (l: Lectura) => `«${l.titulo}»${l.hojas.length === 1 ? ` (hoja ${l.hojas[0]})` : ""}`;

type FuenteP = { id: string; nombre: string; manda: boolean };
type ProcR = ElementoP & { dueno_texto: string | null; dueno_unidad_id: string | null };
async function procesos(c: Ctx) {
  if (!c.cache.has("procesos")) {
    const pr = c.s.schema("procesos");
    const { data: fs } = await pr.from("fuente").select("id, nombre, manda").eq("proyecto_id", c.proyectoId);
    const ps: ProcR[] = [];
    if (fs?.length) for (let desde = 0; desde < 20_000; desde += 1000) {
      const { data } = await pr.from("proceso").select("id, fuente_id, padre_id, nivel, codigo, nombre, llave, dueno_texto, dueno_unidad_id").eq("proyecto_id", c.proyectoId).order("id").range(desde, desde + 999);
      ps.push(...((data ?? []) as ProcR[]));
      if ((data ?? []).length < 1000) break;
    }
    const { data: asg } = fs?.length ? await pr.from("asignacion").select("proceso_id, unidad_id, estado").eq("proyecto_id", c.proyectoId).limit(20000) : { data: [] };
    c.cache.set("procesos", { fuentes: (fs ?? []) as FuenteP[], ps, asg: (asg ?? []) as { proceso_id: string; unidad_id: string; estado: string }[] });
  }
  return c.cache.get("procesos") as { fuentes: FuenteP[]; ps: ProcR[]; asg: { proceso_id: string; unidad_id: string; estado: string }[] };
}
const refProceso = (p: { id: string; codigo: string; nombre: string }): Referencia => ({ tipo: "proceso", id: p.id, etiqueta: `${p.codigo} ${p.nombre}` });
const refFuente = (f: FuenteP): Referencia => ({ tipo: "fuente_procesos", id: f.id, etiqueta: f.nombre });

type MiembroR = { comite_id: string; fuente: string; rol: string; texto: string; unidad_id: string | null; cargo_id: string | null };
type ComiteR = { id: string; nombre: string; estado: string };
async function gobierno(c: Ctx) {
  if (!c.cache.has("gobierno")) {
    const org = c.s.schema("org");
    const [{ data: cs }, { data: ms }, { data: ns }] = await Promise.all([
      org.from("comite").select("id, nombre, estado").eq("proyecto_id", c.proyectoId),
      org.from("comite_miembro").select("comite_id, fuente, rol, texto, unidad_id, cargo_id").eq("proyecto_id", c.proyectoId).order("orden").limit(10000),
      org.from("nivel_aprobacion").select("id, fuente, operacion, aprobador_texto, unidad_id, comite_id, cargo_id, nivel_cargo, tipo_unidad, monto_desde, monto_hasta, moneda, condicion").eq("proyecto_id", c.proyectoId).order("orden").limit(10000),
    ]);
    c.cache.set("gobierno", { comites: (cs ?? []) as ComiteR[], miembros: (ms ?? []) as MiembroR[], niveles: ns ?? [] });
  }
  return c.cache.get("gobierno") as { comites: ComiteR[]; miembros: MiembroR[]; niveles: { id: string; fuente: string; operacion: string; aprobador_texto: string; unidad_id: string | null; comite_id: string | null; cargo_id: string | null; nivel_cargo: string | null; tipo_unidad: string | null; monto_desde: number | null; monto_hasta: number | null; moneda: string | null; condicion: string | null }[] };
}
const refComite = (x: ComiteR): Referencia => ({ tipo: "comite", id: x.id, etiqueta: x.nombre });
type FuenteR = { id: string; entidad: Entidad; nombre: string; parametros: Record<string, number>; totales_control: Record<string, number> };
type RegistroR = { id: string; fuente_id: string; entidad: Entidad; codigo: string | null; nombre: string; estado: string | null; nivel: string | null; fecha: string | null; cantidad: number; valor: number | null; valor_texto: string | null; unidad_texto: string | null; unidad_id: string | null; proceso_texto: string | null; datos: Record<string, unknown>; calculo: { medida: string; tabla_id: string; hoja?: string | null; agregado: string } | null };
async function registros(c: Ctx) {
  if (!c.cache.has("registros")) {
    const g = c.s.schema("gestion");
    const { data: fs } = await g.from("fuente").select("id, entidad, nombre, parametros, totales_control").eq("proyecto_id", c.proyectoId);
    const rs: RegistroR[] = [];
    if (fs?.length) for (let desde = 0; desde < 50_000; desde += 1000) {
      const { data } = await g.from("registro").select("id, fuente_id, entidad, codigo, nombre, estado, nivel, fecha, cantidad, valor, valor_texto, unidad_texto, unidad_id, proceso_texto, datos, calculo").eq("proyecto_id", c.proyectoId).order("id").range(desde, desde + 999);
      rs.push(...((data ?? []) as RegistroR[]).map((r) => ({ ...r, cantidad: Number(r.cantidad), valor: r.valor === null ? null : Number(r.valor) })));
      if ((data ?? []).length < 1000) break;
    }
    const { data: p } = await c.s.schema("core").from("proyecto").select("config").eq("id", c.proyectoId).maybeSingle();
    c.cache.set("registros", { fuentes: (fs ?? []) as FuenteR[], rs, config: (p?.config ?? {}) as Record<string, unknown> });
  }
  return c.cache.get("registros") as { fuentes: FuenteR[]; rs: RegistroR[]; config: Record<string, unknown> };
}
const refRegistro = (r: RegistroR): Referencia => ({ tipo: "registro", id: `${ENTIDADES[r.entidad].ruta}/${r.id}`, etiqueta: r.codigo ? `${r.codigo} ${r.nombre}` : r.nombre });
const refFuenteR = (f: FuenteR): Referencia => ({ tipo: "fuente_registros", id: `${ENTIDADES[f.entidad].ruta}/${f.id}`, etiqueta: f.nombre });
/** Campos que el proyecto exige a cada indicador (configurables en la pantalla de Indicadores). */
export function obligatoriosIndicador(config: Record<string, unknown>) {
  const o = ((config.registros as Record<string, Record<string, unknown>> | undefined)?.indicador?.obligatorios) as string[] | undefined;
  return Array.isArray(o) ? o : ENTIDADES.indicador.obligatorios ?? [];
}
const num = (n: number) => n.toLocaleString("es-VE", { maximumFractionDigits: 2 });

const lista = (xs: string[], n = 10) => `${xs.slice(0, n).join("; ")}${xs.length > n ? `; y ${xs.length - n} más` : ""}`;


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
  {
    clave: "cargo_sin_unidad",
    modulo: "Cargos",
    nombre: "Cargos sin unidad",
    descripcion: "Descripciones de cargo que no se pudieron ubicar en el catálogo de unidades. Se resuelven asignando el nombre en la bandeja de Unidades o fijando la unidad en el cargo.",
    async evaluar(c) {
      const sin = (await cargos(c)).filter((x) => !x.unidad_id);
      return sin.length ? [{ clave: "total", titulo: `${sin.length} cargo(s) sin unidad`, detalle: "Sin unidad no entran en los conteos por área ni en la estructura propuesta.", referencias: sin.slice(0, 40).map(refCargo) }] : [];
    },
  },
  {
    clave: "cargo_copia_exacta",
    modulo: "Cargos",
    nombre: "Descripciones de cargo idénticas",
    descripcion: "Cargos distintos con el mismo propósito y las mismas funciones, palabra por palabra. Puede ser un estándar válido o un copiar y pegar sin ajustar.",
    async evaluar(c) {
      const grupos = new Map<string, CargoR[]>();
      for (const x of await cargos(c)) if (x.funciones.length) grupos.set(x.huella, [...(grupos.get(x.huella) ?? []), x]);
      return [...grupos.entries()].filter(([, xs]) => xs.length > 1).map(([k, xs]) => {
        const titulos = [...new Set(xs.map((x) => x.titulo))];
        return { clave: k, titulo: titulos.length > 1 ? `${xs.length} cargos con la misma descripción: ${titulos.slice(0, 3).join(", ")}${titulos.length > 3 ? "…" : ""}` : `«${titulos[0]}» aparece ${xs.length} veces con la misma descripción`, detalle: "Propósito y funciones coinciden palabra por palabra.", referencias: xs.slice(0, 20).map(refCargo) };
      });
    },
  },
  {
    clave: "cargo_proposito_otra_unidad",
    modulo: "Cargos",
    nombre: "Propósito que nombra otra unidad",
    descripcion: "El propósito del cargo menciona una unidad que no es la suya ni una de sus superiores o dependientes. Suele delatar un bloque copiado de otra descripción.",
    async evaluar(c) {
      const us = await unidades(c);
      const padre = new Map(us.map((u) => [u.id, u.padre_id]));
      const cadena = (id: string) => { const out = new Set<string>(); let cur: string | null = id, n = 0; while (cur && n++ < 30) { out.add(cur); cur = padre.get(cur) ?? null; } return out; };
      const llaves = us.map((u) => ({ u, k: llaveUnidad(u.nombre) })).filter((x) => x.k.split(" ").length >= 3);
      const casos: Caso[] = [];
      for (const x of await cargos(c)) {
        if (!x.unidad_id || !x.proposito) continue;
        const propia = cadena(x.unidad_id);
        const texto = ` ${llaveUnidad(x.proposito)} `;
        const otras = llaves.filter(({ u, k }) => texto.includes(` ${k} `) && !propia.has(u.id) && !cadena(u.id).has(x.unidad_id!));
        if (otras.length) casos.push({ clave: x.id, titulo: `«${x.titulo}» nombra en su propósito a ${otras.map((o) => o.u.nombre).join(", ")}`, detalle: "Revisa si el propósito se copió de otra área.", referencias: [refCargo(x), ...otras.map((o) => ref(o.u))] });
      }
      return casos;
    },
  },
  {
    clave: "cargo_superior_sin_descripcion",
    modulo: "Cargos",
    nombre: "Reporta a un cargo sin descripción",
    descripcion: "Cargos cuyo «reporta a» no coincide con ninguna descripción importada: falta la descripción del superior o el título está escrito distinto.",
    async evaluar(c) {
      const sin = (await cargos(c)).filter((x) => x.reporta_a_texto && !x.reporta_a_id);
      if (!sin.length) return [];
      const textos = [...new Set(sin.map((x) => x.reporta_a_texto!.trim()))];
      return [{ clave: "total", titulo: `${sin.length} cargo(s) reportan a ${textos.length} cargo(s) sin descripción`, detalle: `Por ejemplo: ${textos.slice(0, 6).join("; ")}.`, referencias: sin.slice(0, 40).map(refCargo) }];
    },
  },
  {
    clave: "dotacion_total_control",
    modulo: "Dotación",
    nombre: "Total de la tabla que no cuadra",
    descripcion: "La fila «Total» del archivo no coincide con la suma de sus filas: falta o sobra alguna fila, o el total está escrito a mano.",
    umbral: { etiqueta: "Diferencia admitida", defecto: 0, min: 0, max: 100, paso: 1 },
    async evaluar(c) {
      const { lecturas, datos } = await dotacion(c);
      const casos: Caso[] = [];
      for (const l of lecturas) for (const [medida, total] of Object.entries(l.totales_control ?? {})) {
        const propios = datos.filter((d) => d.importacion_id === l.id && d.medida === medida);
        const suma = propios.reduce((a, d) => a + d.valor, 0);
        if (Math.abs(suma - Number(total)) > c.umbral + 1e-6) casos.push({
          clave: `${l.id}:${medida}`,
          titulo: `${nombreLectura(l)}: el total dice ${formatoValor(medida, Number(total))} ${MEDIDA.get(medida)?.nombre.toLowerCase() ?? medida} y las filas suman ${formatoValor(medida, suma)}`,
          detalle: "Revisa si el total incluye filas que no se leyeron (otra hoja, filas ocultas) o si se escribió a mano.",
          referencias: [refTabla(l)],
        });
      }
      return casos;
    },
  },
  {
    clave: "dotacion_fuentes_no_cuadran",
    modulo: "Dotación",
    nombre: "Dos tablas que no cuadran",
    descripcion: "Dos documentos distintos traen la misma medida de movimiento (egresos, ingresos) y no dan lo mismo en una misma unidad, comparada al nivel más general que traen las dos. Compara el total de todos sus períodos.",
    umbral: { etiqueta: "Diferencia admitida", defecto: 0, min: 0, max: 100, paso: 1 },
    async evaluar(c) {
      const { lecturas, datos } = await dotacion(c);
      if (lecturas.length < 2) return [];
      const us = await unidades(c);
      const porId = new Map(us.map((u) => [u.id, u]));
      // Se compara al nivel más general que traen las dos tablas: cada dato cuenta en el ancestro más alto
      // (o en su propia unidad) que aparece con datos en alguna de ellas. Así una tabla por vicepresidencia
      // y otra por gerencia se comparan por vicepresidencia, y no se inventan diferencias donde una no detalla.
      const grupoEn = (presentes: Set<string>) => (id: string) => {
        let g = id, cur = porId.get(id), n = 0;
        while (cur && n++ < 30) { if (presentes.has(cur.id)) g = cur.id; cur = cur.padre_id ? porId.get(cur.padre_id) : undefined; }
        return g;
      };
      const casos: Caso[] = [];
      const medidas = [...new Set(datos.map((d) => d.medida))].filter((m) => MEDIDA.get(m)?.tipo === "flujo");
      for (const medida of medidas) {
        const deMedida = datos.filter((d) => d.medida === medida && d.unidad_id);
        const periodos = new Map<string, Set<string>>();
        for (const d of deMedida) periodos.set(d.importacion_id, (periodos.get(d.importacion_id) ?? new Set()).add(d.periodo ?? "sin período"));
        const ls = lecturas.filter((l) => periodos.has(l.id));
        for (let i = 0; i < ls.length; i++) for (let j = i + 1; j < ls.length; j++) {
          const a = ls[i], b = ls[j];
          if (a.documento_id === b.documento_id) continue;
          const par = deMedida.filter((d) => d.importacion_id === a.id || d.importacion_id === b.id);
          const grupo = grupoEn(new Set(par.map((d) => d.unidad_id!)));
          const A = new Map<string, number>(), B = new Map<string, number>();
          for (const d of par) { const m = d.importacion_id === a.id ? A : B; const g = grupo(d.unidad_id!); m.set(g, (m.get(g) ?? 0) + d.valor); }
          const difs = [...new Set([...A.keys(), ...B.keys()])].map((g) => ({ g, x: A.get(g) ?? 0, y: B.get(g) ?? 0 })).filter((d) => Math.abs(d.x - d.y) > c.umbral);
          if (!difs.length) continue;
          const sa = [...A.values()].reduce((s, v) => s + v, 0), sb = [...B.values()].reduce((s, v) => s + v, 0);
          const nom = (g: string) => porId.get(g)?.nombre ?? "unidad";
          const per = (id: string) => { const p = [...(periodos.get(id) ?? [])]; return p.length > 3 ? `${p.length} períodos` : p.join(", "); };
          casos.push({
            clave: `${medida}:${[a.id, b.id].sort().join(":")}`,
            titulo: `${MEDIDA.get(medida)!.nombre}: ${nombreLectura(a)} suma ${formatoValor(medida, sa)} y ${nombreLectura(b)} ${formatoValor(medida, sb)}; no cuadran en ${difs.length} unidad(es)`,
            detalle: `${difs.slice(0, 12).map((d) => `${nom(d.g)}: ${formatoValor(medida, d.x)} frente a ${formatoValor(medida, d.y)}`).join("; ")}${difs.length > 12 ? "…" : ""}. Períodos: ${per(a.id)} frente a ${per(b.id)}; si no cubren lo mismo, la diferencia puede ser de calendario.`,
            referencias: [refTabla(a), refTabla(b), ...difs.slice(0, 20).flatMap((d) => (porId.get(d.g) ? [ref(porId.get(d.g)!)] : []))],
          });
        }
      }
      return casos;
    },
  },
  {
    clave: "dotacion_fila_no_cuadra",
    modulo: "Dotación",
    nombre: "Cifras de una fila que no cuadran entre sí",
    descripcion: "En una misma fila, la tasa de rotación declarada no es egresos entre personas, o las plazas autorizadas no son ocupadas más vacantes.",
    umbral: { etiqueta: "Tolerancia de la tasa (décimas de punto %)", defecto: 1, min: 0, max: 50, paso: 1 },
    async evaluar(c) {
      const { lecturas, datos } = await dotacion(c);
      const filas = new Map<string, Record<string, number>>();
      for (const d of datos) { const k = `${d.importacion_id}|${d.hoja}|${d.fila}`; filas.set(k, { ...(filas.get(k) ?? {}), [d.medida]: d.valor }); }
      const malas = new Map<string, string[]>();
      for (const [k, f] of filas) {
        const [imp, hoja, fila] = k.split("|");
        let problema: string | null = null;
        if (f.rotacion !== undefined && f.egresos !== undefined && f.dotacion) {
          const calc = f.egresos / f.dotacion;
          if (Math.abs(calc - f.rotacion) * 1000 > c.umbral + 1e-9) problema = `hoja ${hoja}, fila ${fila}: declara ${formatoValor("rotacion", f.rotacion)} y ${f.egresos} entre ${f.dotacion} da ${formatoValor("rotacion", calc)}`;
        }
        if (!problema && f.plazas_autorizadas !== undefined && f.plazas_ocupadas !== undefined && f.vacantes !== undefined && Math.abs(f.plazas_autorizadas - f.plazas_ocupadas - f.vacantes) > 1e-6)
          problema = `hoja ${hoja}, fila ${fila}: ${f.plazas_autorizadas} autorizadas frente a ${f.plazas_ocupadas} ocupadas + ${f.vacantes} vacantes`;
        if (problema) malas.set(imp, [...(malas.get(imp) ?? []), problema]);
      }
      return lecturas.filter((l) => malas.has(l.id)).map((l) => {
        const m = malas.get(l.id)!;
        return { clave: l.id, titulo: `${nombreLectura(l)}: ${m.length} fila(s) cuyas cifras no cuadran entre sí`, detalle: `${m.slice(0, 10).join("; ")}${m.length > 10 ? "…" : ""}.`, referencias: [refTabla(l)] };
      });
    },
  },
  {
    clave: "dotacion_cargo_sin_descripcion",
    modulo: "Dotación",
    nombre: "Cargo de una tabla sin descripción en su unidad",
    descripcion: "La tabla nombra un cargo en una unidad donde no hay ninguna descripción de cargo que empiece así. Solo se evalúa si el proyecto ya tiene descripciones importadas.",
    async evaluar(c) {
      const cs = await cargos(c);
      if (!cs.length) return [];
      const { datos } = await dotacion(c);
      const llaves = new Map<string, string[]>();
      for (const x of cs) if (x.unidad_id) llaves.set(x.unidad_id, [...(llaves.get(x.unidad_id) ?? []), llaveUnidad(x.titulo)]);
      const us = new Map((await unidades(c)).map((u) => [u.id, u]));
      const faltan = new Map<string, { u: string; cargo: string }>();
      for (const d of datos) {
        if (!d.cargo_texto || !d.unidad_id || !d.unidad_exacta || d.cargo_id) continue;
        const k = llaveUnidad(d.cargo_texto);
        if ((llaves.get(d.unidad_id) ?? []).some((t) => t === k || t.startsWith(`${k} `))) continue;
        faltan.set(`${d.unidad_id}|${k}`, { u: d.unidad_id, cargo: d.cargo_texto });
      }
      if (!faltan.size) return [];
      const lista = [...faltan.values()];
      const unidadesCon = [...new Set(lista.map((x) => x.u))];
      return [{
        clave: "total",
        titulo: `${lista.length} cargo(s) de las tablas sin descripción en su unidad`,
        detalle: `Por ejemplo: ${lista.slice(0, 8).map((x) => `${x.cargo} en ${us.get(x.u)?.nombre ?? "su unidad"}`).join("; ")}. Puede faltar la descripción o la tabla ubica el cargo en otra unidad.`,
        referencias: unidadesCon.slice(0, 30).flatMap((id) => (us.get(id) ? [ref(us.get(id)!)] : [])),
      }];
    },
  },
  {
    clave: "procesos_fuentes_distintas",
    modulo: "Procesos",
    nombre: "Fuentes de procesos que no coinciden",
    descripcion: "Compara cada fuente de procesos (por ejemplo, el mapa) con la que manda (por ejemplo, el inventario): elementos que están en una y no en la otra, y elementos que cuelgan de otro padre.",
    async evaluar(c) {
      const { fuentes, ps } = await procesos(c);
      const base = fuentes.find((f) => f.manda);
      if (!base) return [];
      const casos: Caso[] = [];
      for (const f of fuentes.filter((x) => !x.manda)) {
        const d = compararFuentes(ps.filter((p) => p.fuente_id === base.id), ps.filter((p) => p.fuente_id === f.id));
        const NIV = ["macroproceso(s)", "proceso(s)", "subproceso(s)"];
        const cuenta = (xs: { nivel: number }[]) => [0, 1, 2].map((n) => [n, xs.filter((x) => x.nivel === n).length] as const).filter(([, k]) => k).map(([n, k]) => `${k} ${NIV[n]}`).join(", ");
        if (d.soloEnOtra.length) casos.push({ clave: `${f.id}:solo_otra`, titulo: `«${f.nombre}» trae ${cuenta(d.soloEnOtra)} que no están en «${base.nombre}»`, detalle: `${lista(d.soloEnOtra.map((x) => x.ruta), 15)}.`, referencias: [refFuente(f), refFuente(base)] });
        if (d.soloEnBase.length) casos.push({ clave: `${f.id}:solo_base`, titulo: `«${base.nombre}» trae ${cuenta(d.soloEnBase)} que no están en «${f.nombre}»`, detalle: `${lista(d.soloEnBase.map((x) => x.ruta), 15)}. Solo se cuentan los elementos cuyo padre la otra fuente detalla.`, referencias: [refFuente(base), refFuente(f)] });
        if (d.otroPadre.length) casos.push({ clave: `${f.id}:otro_padre`, titulo: `${d.otroPadre.length} elemento(s) cuelgan de otro padre en «${f.nombre}» que en «${base.nombre}»`, detalle: `${lista(d.otroPadre.map((x) => `${x.nombre}: ${x.base} frente a ${x.otra}`), 10)}.`, referencias: [refFuente(f), refFuente(base)] });
      }
      return casos;
    },
  },
  {
    clave: "proceso_sin_ejecutor",
    modulo: "Procesos",
    nombre: "Proceso sin unidad que lo ejecute",
    descripcion: "Elementos sin hijos de la fuente que manda (normalmente subprocesos) sin ninguna unidad ejecutora confirmada en la matriz. Se agrupan por macroproceso.",
    async evaluar(c) {
      const { fuentes, ps, asg } = await procesos(c);
      const base = fuentes.find((f) => f.manda);
      if (!base) return [];
      const mios = ps.filter((p) => p.fuente_id === base.id);
      const porId = new Map(mios.map((p) => [p.id, p]));
      const conHijos = new Set(mios.map((p) => p.padre_id).filter(Boolean));
      const confirmados = new Set(asg.filter((a) => a.estado === "confirmada").map((a) => a.proceso_id));
      const propuestos = new Set(asg.filter((a) => a.estado === "propuesta").map((a) => a.proceso_id));
      const macro = (p: ProcR) => { let cur = p, n = 0; while (cur.padre_id && n++ < 5) cur = porId.get(cur.padre_id) ?? cur; return cur; };
      const grupos = new Map<string, ProcR[]>();
      for (const p of mios) if (!conHijos.has(p.id) && !confirmados.has(p.id)) { const m = macro(p); grupos.set(m.id, [...(grupos.get(m.id) ?? []), p]); }
      return [...grupos].map(([mid, xs]) => {
        const m = porId.get(mid)!;
        const prop = xs.filter((x) => propuestos.has(x.id)).length;
        return { clave: mid, titulo: `${m.codigo} ${m.nombre}: ${xs.length} elemento(s) sin ejecutor confirmado`, detalle: `${lista(xs.map((x) => `${x.codigo} ${x.nombre}`), 12)}.${prop ? ` ${prop} tienen una propuesta por revisar.` : ""}`, referencias: [refProceso(m)] };
      });
    },
  },
  {
    clave: "proceso_varios_duenos",
    modulo: "Procesos",
    nombre: "Proceso con más de un dueño",
    descripcion: "Un proceso cuyos elementos declaran dueños distintos (en la fuente que manda). Puede ser correcto, pero conviene que un proceso tenga un responsable.",
    async evaluar(c) {
      const { fuentes, ps } = await procesos(c);
      const base = fuentes.find((f) => f.manda);
      if (!base) return [];
      const mios = ps.filter((p) => p.fuente_id === base.id);
      const us = new Map((await unidades(c)).map((u) => [u.id, u.nombre]));
      const hijos = new Map<string, ProcR[]>();
      for (const p of mios) if (p.padre_id) hijos.set(p.padre_id, [...(hijos.get(p.padre_id) ?? []), p]);
      const casos: Caso[] = [];
      for (const p of mios.filter((x) => x.nivel === 1)) {
        const todos = [p, ...(hijos.get(p.id) ?? [])];
        const duenos = new Map<string, string>();
        for (const x of todos) if (x.dueno_texto) duenos.set(x.dueno_unidad_id ?? `t:${llaveUnidad(x.dueno_texto)}`, x.dueno_unidad_id ? us.get(x.dueno_unidad_id) ?? x.dueno_texto : x.dueno_texto);
        if (duenos.size > 1) casos.push({ clave: p.id, titulo: `${p.codigo} ${p.nombre}: ${duenos.size} dueños distintos`, detalle: `${[...duenos.values()].join("; ")}.`, referencias: [refProceso(p)] });
      }
      return casos;
    },
  },
  {
    clave: "proceso_dueno_inexistente",
    modulo: "Procesos",
    nombre: "Dueño de proceso que no está en la estructura",
    descripcion: "El dueño que declara una fuente de procesos no se reconoce en el catálogo de unidades vigente (ni como unidad ni como titular de una).",
    async evaluar(c) {
      const { fuentes, ps } = await procesos(c);
      const nombreF = new Map(fuentes.map((f) => [f.id, f.nombre]));
      const grupos = new Map<string, { texto: string; ps: ProcR[] }>();
      for (const p of ps) if (p.dueno_texto && !p.dueno_unidad_id) { const k = normalizar(p.dueno_texto); grupos.set(k, { texto: grupos.get(k)?.texto ?? p.dueno_texto, ps: [...(grupos.get(k)?.ps ?? []), p] }); }
      return [...grupos].map(([k, g]) => ({
        clave: k,
        titulo: `«${g.texto}» es dueño de ${g.ps.length} elemento(s) y no está en la estructura`,
        detalle: `En ${[...new Set(g.ps.map((p) => nombreF.get(p.fuente_id)))].join(" y ")}: ${lista(g.ps.map((p) => `${p.codigo} ${p.nombre}`), 8)}. Si es otro nombre de una unidad, asígnalo en la bandeja de Unidades.`,
        referencias: [{ tipo: "pendiente", id: k, etiqueta: g.texto } as Referencia, ...g.ps.slice(0, 5).map(refProceso)],
      }));
    },
  },
  {
    clave: "comite_miembro_inexistente",
    modulo: "Gobierno",
    nombre: "Comité con integrantes que no están en la estructura",
    descripcion: "Quien preside, la secretaría o un miembro de un comité no se reconoce como unidad ni como cargo del proyecto.",
    async evaluar(c) {
      const { comites, miembros } = await gobierno(c);
      return comites.filter((x) => x.estado !== "suprimido").flatMap((x) => {
        const malos = miembros.filter((m) => m.comite_id === x.id && !m.unidad_id && !m.cargo_id);
        if (!malos.length) return [];
        return [{ clave: x.id, titulo: `${x.nombre}: ${malos.length} integrante(s) que no están en la estructura`, detalle: `${lista([...new Set(malos.map((m) => `${m.texto} (${m.rol === "preside" ? "preside" : m.rol === "secretaria" ? "secretaría" : m.rol}, según ${m.fuente})`))])}.`, referencias: [refComite(x)] }];
      });
    },
  },
  {
    clave: "comite_composicion_distinta",
    modulo: "Gobierno",
    nombre: "Composición de un comité distinta según la fuente",
    descripcion: "Dos fuentes (por ejemplo, un cuadro comparativo y la ficha del comité) dan presidencia, secretaría o miembros distintos para el mismo comité.",
    async evaluar(c) {
      const { comites, miembros } = await gobierno(c);
      const casos: Caso[] = [];
      for (const x of comites) {
        const ms = miembros.filter((m) => m.comite_id === x.id);
        const fs = [...new Set(ms.map((m) => m.fuente))];
        if (fs.length < 2) continue;
        const clave = (m: MiembroR) => `${m.rol === "suplente" || m.rol === "invitado" ? "miembro" : m.rol}|${m.unidad_id ?? m.cargo_id ?? llaveUnidad(m.texto)}`;
        const difs: string[] = [];
        for (let i = 0; i < fs.length; i++) for (let j = i + 1; j < fs.length; j++) {
          const A = ms.filter((m) => m.fuente === fs[i]), B = ms.filter((m) => m.fuente === fs[j]);
          const kb = new Set(B.map(clave)), ka = new Set(A.map(clave));
          const soloA = A.filter((m) => !kb.has(clave(m))), soloB = B.filter((m) => !ka.has(clave(m)));
          const rol = (m: MiembroR) => (m.rol === "preside" ? "preside " : m.rol === "secretaria" ? "secretaría " : "");
          if (soloA.length) difs.push(`solo en ${fs[i]}: ${soloA.map((m) => `${rol(m)}${m.texto}`).join(", ")}`);
          if (soloB.length) difs.push(`solo en ${fs[j]}: ${soloB.map((m) => `${rol(m)}${m.texto}`).join(", ")}`);
        }
        if (difs.length) casos.push({ clave: x.id, titulo: `${x.nombre}: la composición cambia según la fuente`, detalle: `${difs.join(". ")}.`, referencias: [refComite(x)] });
      }
      return casos;
    },
  },
  {
    clave: "comite_suprimido_citado",
    modulo: "Gobierno",
    nombre: "Comité suprimido que se sigue nombrando",
    descripcion: "Un comité marcado como suprimido aparece como aprobador, en la descripción de un cargo o en lo dicho en las entrevistas.",
    async evaluar(c) {
      const { comites, niveles } = await gobierno(c);
      const sup = comites.filter((x) => x.estado === "suprimido");
      if (!sup.length) return [];
      const vivos = new Set(comites.filter((x) => x.estado !== "suprimido").map((x) => llaveComite(x.nombre)));
      const cs = await cargos(c);
      const { data: segs } = await c.s.schema("evidencia").from("segmento").select("texto, entrevista_id").eq("proyecto_id", c.proyectoId).ilike("texto", "%comit%").limit(3000);
      const casos: Caso[] = [];
      for (const x of sup) {
        const k = llaveComite(x.nombre);
        if (!k || vivos.has(k)) continue; // si hay uno vigente con el mismo nombre, la mención no distingue
        const re = new RegExp(`comit[eé]s?\\s+(de(l| la| los)?\\s+)?${k.split(" ").map((w) => `${w.slice(0, 5)}\\w*`).join("\\W+(?:\\w+\\W+){0,2}")}`, "i");
        const donde: string[] = [];
        const aprueba = niveles.filter((n) => n.comite_id === x.id);
        if (aprueba.length) donde.push(`aprueba en ${aprueba.length} nivel(es) de «${aprueba[0].operacion}»`);
        const enCargos = cs.filter((g) => re.test(normalizar([g.proposito ?? "", ...(g.funciones ?? [])].join(" "))));
        if (enCargos.length) donde.push(`lo nombran ${enCargos.length} descripción(es) de cargo (${enCargos.slice(0, 4).map((g) => g.titulo).join(", ")})`);
        const enEnt = new Set((segs ?? []).filter((sg) => re.test(normalizar(sg.texto ?? ""))).map((sg) => sg.entrevista_id));
        if (enEnt.size) donde.push(`se menciona en ${enEnt.size} entrevista(s)`);
        if (donde.length) casos.push({ clave: x.id, titulo: `${x.nombre} está suprimido y se sigue nombrando`, detalle: `${donde.join("; ")}.`, referencias: [refComite(x), ...enCargos.slice(0, 5).map(refCargo)] });
      }
      return casos;
    },
  },
  {
    clave: "aprobador_inexistente",
    modulo: "Gobierno",
    nombre: "Aprobador que no está en la estructura",
    descripcion: "Un nivel de aprobación nombra un aprobador que no se reconoce como unidad, comité, cargo, nivel de cargo ni tipo de unidad del proyecto.",
    async evaluar(c) {
      const { niveles } = await gobierno(c);
      const malos = niveles.filter((n) => !n.unidad_id && !n.comite_id && !n.cargo_id && !n.nivel_cargo && !n.tipo_unidad);
      const porFuente = new Map<string, string[]>();
      for (const n of malos) porFuente.set(n.fuente, [...new Set([...(porFuente.get(n.fuente) ?? []), n.aprobador_texto])]);
      return [...porFuente].map(([f, xs]) => ({ clave: normalizar(f), titulo: `${f}: ${xs.length} aprobador(es) que no están en la estructura`, detalle: `${lista(xs)}.`, referencias: [{ tipo: "aprobacion", id: normalizar(f), etiqueta: f } as Referencia] }));
    },
  },
  {
    clave: "aprobacion_rangos",
    modulo: "Gobierno",
    nombre: "Rangos de aprobación con huecos o solapes",
    descripcion: "Para una misma operación, los montos de los niveles de aprobación dejan un hueco o se pisan. El umbral es la diferencia que se tolera entre el «hasta» de un nivel y el «desde» del siguiente.",
    umbral: { etiqueta: "Diferencia tolerada", defecto: 1, min: 0, max: 1000, paso: 1 },
    async evaluar(c) {
      const { niveles } = await gobierno(c);
      const grupos = new Map<string, typeof niveles>();
      for (const n of niveles) if (n.monto_desde !== null || n.monto_hasta !== null) { const k = `${n.fuente}|${normalizar(n.operacion)}`; grupos.set(k, [...(grupos.get(k) ?? []), n]); }
      const casos: Caso[] = [];
      for (const [k, xs] of grupos) {
        const ord = [...xs].filter((n) => !/informativ/i.test(n.condicion ?? "")).sort((a, b) => Number(a.monto_desde ?? 0) - Number(b.monto_desde ?? 0));
        const problemas: string[] = [];
        for (let i = 1; i < ord.length; i++) {
          const prev = ord[i - 1], cur = ord[i];
          if (prev.monto_hasta === null) { problemas.push(`«${prev.aprobador_texto}» no tiene tope y le sigue «${cur.aprobador_texto}»`); continue; }
          const dif = Number(cur.monto_desde ?? 0) - Number(prev.monto_hasta);
          if (dif > c.umbral) problemas.push(`hueco entre ${Number(prev.monto_hasta).toLocaleString("es-VE")} y ${Number(cur.monto_desde).toLocaleString("es-VE")}`);
          else if (dif < 0) problemas.push(`«${prev.aprobador_texto}» y «${cur.aprobador_texto}» se pisan desde ${Number(cur.monto_desde).toLocaleString("es-VE")}`);
        }
        if (problemas.length) casos.push({ clave: k, titulo: `${xs[0].operacion}: rangos de aprobación con huecos o solapes`, detalle: `${problemas.join("; ")}.`, referencias: [{ tipo: "aprobacion", id: normalizar(xs[0].fuente), etiqueta: xs[0].fuente }] });
      }
      return casos;
    },
  },
  {
    clave: "registros_total_control",
    modulo: "Gestión",
    nombre: "Total de un archivo que no cuadra con sus filas",
    descripcion: "Un archivo de indicadores, cartera, demanda, normativa o carga declara un total (fila «total») distinto de la suma de lo leído. Suele indicar filas de subtotal mal marcadas o filas perdidas.",
    umbral: { etiqueta: "Diferencia admitida", defecto: 0, min: 0, max: 100, paso: 1 },
    async evaluar(c) {
      const { fuentes, rs } = await registros(c);
      const casos: Caso[] = [];
      for (const f of fuentes) {
        const total = f.totales_control?.cantidad;
        if (typeof total !== "number") continue;
        const suma = rs.filter((r) => r.fuente_id === f.id).reduce((a, r) => a + r.cantidad, 0);
        if (Math.abs(suma - total) > c.umbral + 1e-6) casos.push({ clave: f.id, titulo: `«${f.nombre}»: el total declarado (${num(total)}) no cuadra con lo leído (${num(suma)})`, referencias: [refFuenteR(f)] });
      }
      return casos;
    },
  },
  {
    clave: "indicador_incompleto",
    modulo: "Gestión",
    nombre: "Indicadores con datos faltantes",
    descripcion: "Indicadores a los que les falta alguno de los campos que el proyecto exige (por defecto unidad responsable, fórmula, meta y frecuencia). Los faltantes se pueden pedir al cliente desde Indicadores.",
    async evaluar(c) {
      const { fuentes, rs, config } = await registros(c);
      const obl = obligatoriosIndicador(config);
      const destinos = Object.fromEntries(ENTIDADES.indicador.campos.map((x) => [x.clave, x.destino]));
      const nombreCampo = new Map(ENTIDADES.indicador.campos.map((x) => [x.clave, x.nombre.toLowerCase()]));
      const casos: Caso[] = [];
      for (const f of fuentes.filter((x) => x.entidad === "indicador")) {
        const malos = rs.filter((r) => r.fuente_id === f.id).map((r) => ({ r, f: faltantes(r, obl, destinos) })).filter((x) => x.f.length);
        if (!malos.length) continue;
        const cuenta = new Map<string, number>();
        for (const m of malos) for (const k of m.f) cuenta.set(k, (cuenta.get(k) ?? 0) + 1);
        casos.push({
          clave: f.id, titulo: `«${f.nombre}»: ${malos.length} indicador(es) con datos faltantes`,
          detalle: `Faltan: ${[...cuenta].map(([k, n]) => `${nombreCampo.get(k) ?? k} (${n})`).join(", ")}.`,
          referencias: [refFuenteR(f), ...malos.slice(0, 8).map((m) => refRegistro(m.r))],
        });
      }
      return casos;
    },
  },
  {
    clave: "indicador_vs_calculado",
    modulo: "Gestión",
    nombre: "Indicador declarado frente al calculado",
    descripcion: "Un indicador que el equipo enlazó con una medida de las tablas de dotación (por ejemplo, la rotación) declara un valor distinto del que sale de las tablas. El umbral es la diferencia tolerada en décimas de punto porcentual (o en unidades si no es una tasa).",
    umbral: { etiqueta: "Diferencia tolerada (décimas)", defecto: 5, min: 0, max: 100, paso: 1 },
    async evaluar(c) {
      const [{ rs }, { lecturas, datos }] = await Promise.all([registros(c), dotacion(c)]);
      const casos: Caso[] = [];
      for (const r of rs.filter((x) => x.entidad === "indicador" && x.calculo && x.valor !== null)) {
        const l = lecturas.find((x) => x.id === r.calculo!.tabla_id);
        if (!l) continue;
        const calc = calcularMedida(datos.filter((d) => d.importacion_id === l.id && (!r.calculo!.hoja || d.hoja === r.calculo!.hoja)), r.calculo!.medida, r.calculo!.agregado);
        if (!calc) continue;
        const tasa = MEDIDA.get(r.calculo!.medida)?.tipo === "tasa";
        const dif = Math.abs(calc.valor - r.valor!) * (tasa ? 1000 : 10);
        if (dif > c.umbral + 1e-9) casos.push({
          clave: r.id, titulo: `${r.nombre}: declara ${r.valor_texto ?? formatoValor(r.calculo!.medida, r.valor!)} y las tablas dan ${formatoValor(r.calculo!.medida, calc.valor)}`,
          detalle: `Calculado de ${nombreLectura(l)}${r.calculo!.hoja ? `, hoja ${r.calculo!.hoja}` : ""}, ${MEDIDA.get(r.calculo!.medida)?.nombre.toLowerCase() ?? r.calculo!.medida}, ${r.calculo!.agregado === "suma" ? "acumulado" : r.calculo!.agregado} de ${calc.periodos} período(s).`,
          referencias: [refRegistro(r), refTabla(l)],
        });
      }
      return casos;
    },
  },
  {
    clave: "norma_codigo_duplicado",
    modulo: "Gestión",
    nombre: "Códigos de normativa duplicados",
    descripcion: "Dos o más documentos de la normativa del cliente tienen el mismo código.",
    async evaluar(c) {
      const { rs } = await registros(c);
      const grupos = new Map<string, RegistroR[]>();
      for (const r of rs.filter((x) => x.entidad === "norma" && x.codigo)) { const k = normalizar(r.codigo!).replace(/\s+/g, ""); grupos.set(k, [...(grupos.get(k) ?? []), r]); }
      const dup = [...grupos.values()].filter((xs) => xs.length > 1);
      if (!dup.length) return [];
      return [{
        clave: "total", titulo: `${dup.length} código(s) de normativa repetidos`,
        detalle: `${lista(dup.map((xs) => `${xs[0].codigo}: ${[...new Set(xs.map((x) => x.nombre))].join(" / ")}`), 15)}.`,
        referencias: dup.slice(0, 10).map((xs) => refRegistro(xs[0])),
      }];
    },
  },
  {
    clave: "norma_antigua",
    modulo: "Gestión",
    nombre: "Normativa con muchos años",
    descripcion: "Documentos de la normativa del cliente publicados hace más de N años (el umbral). Una sola alerta con el total y las unidades con más documentos viejos.",
    umbral: { etiqueta: "Años", defecto: 5, min: 1, max: 30, paso: 1 },
    async evaluar(c) {
      const [{ rs }, us] = await Promise.all([registros(c), unidades(c)]);
      const normas = rs.filter((x) => x.entidad === "norma");
      const conFecha = normas.filter((x) => x.fecha);
      const limite = limiteAntiguedad(c.umbral);
      const viejas = conFecha.filter((x) => x.fecha! < limite);
      if (!viejas.length) return [];
      const nombre = new Map(us.map((u) => [u.id, u.nombre]));
      const porUnidad = new Map<string, number>();
      for (const v of viejas) { const k = v.unidad_id ? nombre.get(v.unidad_id) ?? v.unidad_texto ?? "sin unidad" : v.unidad_texto ?? "sin unidad"; porUnidad.set(k, (porUnidad.get(k) ?? 0) + 1); }
      return [{
        clave: "total", titulo: `${viejas.length} de ${conFecha.length} documentos de normativa (${Math.round((viejas.length / conFecha.length) * 100)} %) tienen más de ${c.umbral} años`,
        detalle: `Más antiguos por unidad: ${lista([...porUnidad].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} (${n})`), 8)}.${normas.length > conFecha.length ? ` ${normas.length - conFecha.length} sin fecha.` : ""}`,
        referencias: viejas.sort((a, b) => a.fecha!.localeCompare(b.fecha!)).slice(0, 6).map(refRegistro),
      }];
    },
  },
  {
    clave: "dueno_procesos_sin_norma",
    modulo: "Gestión",
    nombre: "Dueños de procesos sin normativa",
    descripcion: "Unidades que son dueñas de procesos en el mapa que manda y no tienen ningún documento de normativa propio ni de sus dependientes. Solo se evalúa si hay normativa cargada.",
    async evaluar(c) {
      const [{ rs }, { fuentes, ps }, us] = await Promise.all([registros(c), procesos(c), unidades(c)]);
      const normas = rs.filter((x) => x.entidad === "norma");
      const manda = fuentes.find((f) => f.manda);
      if (!normas.length || !manda) return [];
      const padre = new Map(us.map((u) => [u.id, u.padre_id]));
      const conNorma = new Set<string>();
      for (const n of normas) { let x: string | null | undefined = n.unidad_id, k = 0; while (x && k++ < 30) { conNorma.add(x); x = padre.get(x); } }
      const duenos = new Map<string, number>();
      for (const p of ps.filter((x) => x.fuente_id === manda.id && x.dueno_unidad_id)) duenos.set(p.dueno_unidad_id!, (duenos.get(p.dueno_unidad_id!) ?? 0) + 1);
      const sin = [...duenos].filter(([u]) => !conNorma.has(u));
      if (!sin.length) return [];
      const nombre = new Map(us.map((u) => [u.id, u]));
      return [{
        clave: "total", titulo: `${sin.length} dueño(s) de procesos sin normativa`,
        detalle: `${lista(sin.map(([u, n]) => `${nombre.get(u)?.nombre ?? "?"} (${n} elemento(s) del mapa)`))}.`,
        referencias: sin.slice(0, 10).flatMap(([u]) => (nombre.get(u) ? [ref(nombre.get(u)!)] : [])),
      }];
    },
  },
  {
    clave: "carga_personas",
    modulo: "Gestión",
    nombre: "Estudio de carga: personas recomendadas frente a las horas",
    descripcion: "En un estudio de carga, las personas que recomienda (actuales más adicionales) no cuadran con las que salen de dividir las horas de trabajo entre las horas efectivas por persona (redondeado hacia arriba). El umbral es la diferencia admitida en personas.",
    umbral: { etiqueta: "Diferencia admitida (personas)", defecto: 0, min: 0, max: 20, paso: 1 },
    async evaluar(c) {
      const { fuentes, rs } = await registros(c);
      const casos: Caso[] = [];
      for (const f of fuentes.filter((x) => x.entidad === "carga")) {
        const hm = Number(f.parametros?.horas_mes);
        if (!(hm > 0)) continue;
        const malos: string[] = [];
        for (const r of rs.filter((x) => x.fuente_id === f.id && x.valor !== null)) {
          const req = Math.ceil(personasRequeridas(r.valor!, hm) - 1e-9);
          const rec = r.cantidad + Number(r.datos.adicionales ?? 0);
          if (Math.abs(req - rec) > c.umbral) malos.push(`${r.nombre}${r.unidad_texto ? ` (${r.unidad_texto})` : ""}: ${num(r.valor!)} h/mes piden ${req} y recomienda ${num(rec)}`);
        }
        if (malos.length) casos.push({ clave: f.id, titulo: `«${f.nombre}»: ${malos.length} cargo(s) donde la recomendación no cuadra con las horas`, detalle: `Con ${num(hm)} horas efectivas por persona al mes. ${lista(malos, 8)}.`, referencias: [refFuenteR(f)] });
      }
      return casos;
    },
  },
  {
    clave: "referente_sin_fuente",
    modulo: "Gestión",
    nombre: "Datos de referentes sin fuente o sin verificar",
    descripcion: "Datos de organizaciones de referencia que no citan su fuente o siguen por verificar. Un referente contextualiza: no es evidencia de un hallazgo, pero sí debe poder rastrearse.",
    async evaluar(c) {
      const { rs } = await registros(c);
      const malos = rs.filter((x) => x.entidad === "referente" && !/descart/i.test(x.estado ?? "") && (!String(x.datos.fuente ?? "").trim() || !/^verificad/i.test(normalizar(x.estado ?? ""))));
      return malos.length ? [{ clave: "total", titulo: `${malos.length} dato(s) de referentes sin fuente o sin verificar`, detalle: `${lista(malos.map((r) => `${r.nombre}: ${String(r.datos.dato ?? r.valor_texto ?? "")}`.trim()))}.`, referencias: malos.slice(0, 10).map(refRegistro) }] : [];
    },
  },
  // ───────────── Informe ─────────────
  {
    clave: "informe_sin_evidencia",
    modulo: "Informe",
    nombre: "Párrafos del informe sin hallazgo que los sostenga",
    descripcion: "Texto de una sección en revisión o validada que no cita ningún hallazgo validado. Lo que se afirma en el informe tiene que poder rastrearse hasta la evidencia.",
    async evaluar(c) {
      const e = c.s.schema("entregables");
      const [{ data: ents }, { data: secs }, { data: bls }, { data: hs }] = await Promise.all([
        e.from("entregable").select("id, codigo, titulo").eq("proyecto_id", c.proyectoId),
        e.from("seccion").select("id, entregable_id, codigo, titulo, estado").eq("proyecto_id", c.proyectoId).in("estado", ["revision", "validado"]),
        e.from("bloque").select("id, seccion_id, contenido, hallazgo_ids").eq("proyecto_id", c.proyectoId).eq("tipo", "texto").limit(5000),
        c.s.schema("evidencia").from("hallazgo").select("id").eq("proyecto_id", c.proyectoId).eq("estado", "validado"),
      ]);
      const validos = new Set((hs ?? []).map((h) => h.id as string));
      const secDe = new Map((secs ?? []).map((x) => [x.id as string, x]));
      const casos: Caso[] = [];
      for (const en of ents ?? []) {
        const malos = (bls ?? []).filter((b) => secDe.get(b.seccion_id)?.entregable_id === en.id && !((b.hallazgo_ids ?? []) as string[]).some((x) => validos.has(x)));
        if (!malos.length) continue;
        const porSec = new Map<string, number>();
        for (const b of malos) { const sx = secDe.get(b.seccion_id)!; porSec.set(`${sx.codigo}. ${sx.titulo}`, (porSec.get(`${sx.codigo}. ${sx.titulo}`) ?? 0) + 1); }
        casos.push({
          clave: en.id, titulo: `${en.codigo}: ${malos.length} párrafo(s) sin hallazgo validado que los sostenga`,
          detalle: `${lista([...porSec].map(([s, n]) => `${s} (${n})`))}.`,
          referencias: [{ tipo: "entregable", id: en.id, etiqueta: en.codigo }, ...malos.slice(0, 5).map((b) => ({ tipo: "bloque" as const, id: `${en.id}/${b.id}`, etiqueta: String((b.contenido as { md?: string }).md ?? "").slice(0, 40) + "…" }))],
        });
      }
      return casos;
    },
  },
  {
    clave: "hallazgo_validado_sin_usar",
    modulo: "Informe",
    nombre: "Hallazgos validados que no aparecen en ningún entregable",
    descripcion: "Hallazgos ya validados que ningún párrafo ni bloque del informe usa. Se evalúa solo cuando el proyecto tiene al menos un entregable con secciones en revisión o validadas.",
    async evaluar(c) {
      const e = c.s.schema("entregables");
      const { count } = await e.from("seccion").select("id", { count: "exact", head: true }).eq("proyecto_id", c.proyectoId).in("estado", ["revision", "validado"]);
      if (!count) return [];
      const [{ data: bls }, { data: hs }] = await Promise.all([
        e.from("bloque").select("hallazgo_ids").eq("proyecto_id", c.proyectoId).limit(5000),
        c.s.schema("evidencia").from("hallazgo").select("id, codigo, titulo").eq("proyecto_id", c.proyectoId).eq("estado", "validado").order("codigo"),
      ]);
      const usados = new Set((bls ?? []).flatMap((b) => (b.hallazgo_ids ?? []) as string[]));
      const libres = (hs ?? []).filter((h) => !usados.has(h.id));
      return libres.length ? [{ clave: "total", titulo: `${libres.length} hallazgo(s) validado(s) fuera del informe`, detalle: `${lista(libres.map((h) => h.codigo))}. O se incorporan o se deja constancia de por qué no.`, referencias: libres.slice(0, 8).map((h) => ({ tipo: "hallazgo" as const, id: h.id, etiqueta: h.codigo })) }] : [];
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
