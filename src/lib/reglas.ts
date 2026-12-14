import type { SupabaseClient } from "@supabase/supabase-js";
import { llaveUnidad, normalizar, type Unidad } from "@/lib/unidades";
import { MEDIDA, formatoValor } from "@/lib/dotacion";

/**
 * Motor de cruces: reglas genéricas que comparan fuentes y producen alertas con su referencia.
 * Ninguna regla conoce a un cliente. Cada proyecto activa las que quiera y ajusta su umbral
 * (core.proyecto.config.reglas_cruce = { clave: { activa, umbral } }).
 * Agregar una regla = agregar una entrada aquí; el resto (bandeja, configuración) la toma sola.
 */
export type Referencia = { tipo: "unidad" | "entrevista" | "pendiente" | "cargo" | "tabla"; id: string; etiqueta: string };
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
