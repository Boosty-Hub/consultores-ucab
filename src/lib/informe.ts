import type { SupabaseClient } from "@supabase/supabase-js";
import { MEDIDA, formatoValor } from "@/lib/dotacion";
import { mmss } from "@/lib/ingesta";
import type { Mascara } from "@/lib/nombres";
import { ENTIDADES } from "@/lib/registros-campos";
import { calcularMedida, faltantes, limiteAntiguedad, personasRequeridas } from "@/lib/registros-calculo";
import { configReglas, obligatoriosIndicador } from "@/lib/reglas";
import { NIVELES } from "@/lib/datos";
import { organigramaInforme } from "@/lib/organigrama-informe";
import { VISTA, type BloqueR, type EntregableR, type EstadoSeccion, type SeccionR, type TablaDato } from "@/lib/informe-campos";

/** Resuelve los datos vivos de los bloques y arma el entregable (vista previa y versión congelada). */

const num = (n: number, dec = 1) => n.toLocaleString("es-VE", { maximumFractionDigits: dec });
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)} %` : "—");
const contar = <T,>(xs: T[], k: (x: T) => string, peso: (x: T) => number = () => 1) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(k(x), (m.get(k(x)) ?? 0) + peso(x));
  return [...m].sort((a, b) => b[1] - a[1]);
};

type Reg = { id: string; fuente_id: string; entidad: string; codigo: string | null; nombre: string; tipo: string | null; estado: string | null; nivel: string | null; fecha: string | null; cantidad: number; valor: number | null; valor_texto: string | null; unidad_texto: string | null; unidad_id: string | null; unidades: { rol: string; texto: string; unidad_id: string | null }[]; proceso_texto: string | null; datos: Record<string, unknown>; calculo: { medida: string; tabla_id: string; hoja?: string | null; agregado: string } | null };

async function registros(s: SupabaseClient, pid: string, entidades: string[], fuenteId?: string) {
  const rs: Reg[] = [];
  for (let desde = 0; desde < 50_000; desde += 1000) {
    let q = s.schema("gestion").from("registro").select("id, fuente_id, entidad, codigo, nombre, tipo, estado, nivel, fecha, cantidad, valor, valor_texto, unidad_texto, unidad_id, unidades, proceso_texto, datos, calculo").eq("proyecto_id", pid).in("entidad", entidades);
    if (fuenteId) q = q.eq("fuente_id", fuenteId);
    const { data } = await q.order("fila").order("id").range(desde, desde + 999);
    rs.push(...((data ?? []) as Reg[]).map((r) => ({ ...r, cantidad: Number(r.cantidad), valor: r.valor === null ? null : Number(r.valor) })));
    if ((data ?? []).length < 1000) break;
  }
  return rs;
}
async function nombresUnidad(s: SupabaseClient, pid: string) {
  const { data } = await s.schema("org").from("unidad").select("id, nombre, tipo, padre_id").eq("proyecto_id", pid).eq("activa", true);
  return new Map((data ?? []).map((u) => [u.id as string, u as { id: string; nombre: string; tipo: string | null; padre_id: string | null }]));
}

export async function resolverVista(s: SupabaseClient, pid: string, config: Record<string, unknown>, vista: string, parametros: Record<string, string>): Promise<TablaDato> {
  const t = await resolverVistaBase(s, pid, config, vista, parametros);
  if (t.columnas.length && !t.filas.length) t.nota = [t.nota, "La fuente no trae datos para esta vista."].filter(Boolean).join(" ");
  return t;
}

async function resolverVistaBase(s: SupabaseClient, pid: string, config: Record<string, unknown>, vista: string, parametros: Record<string, string>): Promise<TablaDato> {
  const v = VISTA.get(vista);
  if (!v) return { titulo: "Dato desconocido", columnas: [], filas: [], nota: `La vista «${vista}» ya no existe.` };
  switch (vista) {
    case "organigrama":
      return organigramaInforme(pid, config, parametros.escenario || "actual", v.nombre);
    case "unidades_por_tipo": {
      const [us, { data: cat }] = await Promise.all([nombresUnidad(s, pid), s.schema("core").from("catalogo_proyecto").select("clave, nombre").eq("proyecto_id", pid).eq("tipo", "tipo_unidad")]);
      const nombre = new Map((cat ?? []).map((c) => [c.clave as string, c.nombre as string]));
      const filas = contar([...us.values()], (u) => (u.tipo ? nombre.get(u.tipo) ?? u.tipo : "Sin tipo"));
      return { titulo: v.nombre, columnas: ["Tipo", "Unidades"], filas: [...filas, ["Total", us.size]] };
    }
    case "procesos_resumen": {
      const pr = s.schema("procesos");
      const { data: f } = await pr.from("fuente").select("id, nombre").eq("proyecto_id", pid).eq("manda", true).maybeSingle();
      if (!f) return { titulo: v.nombre, columnas: [], filas: [], nota: "No hay una fuente de procesos que mande." };
      const ps: { id: string; nivel: number; dueno_texto: string | null; dueno_unidad_id: string | null }[] = [];
      for (let desde = 0; desde < 20_000; desde += 1000) {
        const { data } = await pr.from("proceso").select("id, nivel, dueno_texto, dueno_unidad_id").eq("fuente_id", f.id).order("id").range(desde, desde + 999);
        ps.push(...((data ?? []) as typeof ps)); if ((data ?? []).length < 1000) break;
      }
      const { data: asg } = await pr.from("asignacion").select("proceso_id, estado").eq("proyecto_id", pid).neq("estado", "descartada").limit(20000);
      const conf = new Set((asg ?? []).filter((a) => a.estado === "confirmada").map((a) => a.proceso_id));
      const prop = new Set((asg ?? []).map((a) => a.proceso_id));
      // Los niveles los define cada fuente (0, 1, 2… o 1, 2, 3…): se nombran por su posición.
      const NIV = ["Macroprocesos", "Procesos", "Subprocesos", "Actividades", "Tareas"];
      const niveles = [...new Set(ps.map((x) => x.nivel))].sort((a, b) => a - b);
      const filas = niveles.map((n, i) => {
        const xs = ps.filter((x) => x.nivel === n);
        const dec = xs.filter((x) => x.dueno_texto).length, rec = xs.filter((x) => x.dueno_unidad_id).length;
        return [NIV[i] ?? `Nivel ${i + 1}`, xs.length, dec, `${rec}${dec ? ` (${pct(rec, dec)})` : ""}`, xs.filter((x) => conf.has(x.id)).length, xs.filter((x) => prop.has(x.id) && !conf.has(x.id)).length];
      });
      return { titulo: `${v.nombre} · ${f.nombre}`, columnas: ["Nivel", "Elementos", "Con dueño declarado", "Dueño reconocido", "Ejecutor confirmado", "Ejecutor propuesto"], filas, nota: "Dueño reconocido: el nombre del dueño coincide con una unidad del mapa. Ejecutor: la unidad que lo ejecuta según la matriz dueño/ejecutor." };
    }
    case "comites": {
      const { data: cs } = await s.schema("org").from("comite").select("id, nombre, estado, frecuencia").eq("proyecto_id", pid).order("nombre");
      const { data: ms } = await s.schema("org").from("comite_miembro").select("comite_id").eq("proyecto_id", pid).limit(10000);
      const n = contar(ms ?? [], (m) => m.comite_id as string);
      const integrantes = new Map(n);
      const ESTADO: Record<string, string> = { activo: "Activo", nuevo: "Nuevo", suprimido: "Suprimido", propuesto: "Propuesto" };
      return { titulo: v.nombre, columnas: ["Comité", "Estado", "Frecuencia", "Integrantes registrados"], filas: (cs ?? []).map((c) => [c.nombre, ESTADO[c.estado] ?? c.estado, c.frecuencia ?? "—", integrantes.get(c.id) ?? 0]) };
    }
    case "indicadores_resumen": {
      const rs = await registros(s, pid, ["indicador"]);
      const obl = obligatoriosIndicador(config);
      const destinos = Object.fromEntries(ENTIDADES.indicador.campos.map((c) => [c.clave, c.destino]));
      const nombreCampo = new Map(ENTIDADES.indicador.campos.map((c) => [c.clave, c.nombre.split(" (")[0].toLowerCase()]));
      const filas = contar(rs, (r) => r.nivel ?? "Sin nivel").map(([nivel]) => {
        const xs = rs.filter((r) => (r.nivel ?? "Sin nivel") === nivel);
        const f = xs.map((r) => faltantes(r, obl, destinos));
        return [nivel, xs.length, f.filter((x) => x.length).length, obl.map((k) => `${nombreCampo.get(k)}: ${f.filter((x) => x.includes(k)).length}`).join(" · ")];
      });
      return { titulo: v.nombre, columnas: ["Nivel", "Indicadores", "Incompletos", "Faltan"], filas };
    }
    case "indicadores_comparados": {
      const rs = (await registros(s, pid, ["indicador"])).filter((r) => r.calculo && r.valor !== null);
      const filas: (string | number)[][] = [];
      for (const r of rs) {
        const c = r.calculo!;
        const ds: { periodo: string | null; medida: string; valor: number }[] = [];
        for (let desde = 0; desde < 100_000; desde += 1000) {
          let q = s.schema("org").from("dato_dotacion").select("periodo, medida, valor").eq("importacion_id", c.tabla_id);
          if (c.hoja) q = q.eq("hoja", c.hoja);
          const { data } = await q.order("id").range(desde, desde + 999);
          ds.push(...(data ?? []).map((d) => ({ ...d, valor: Number(d.valor) }))); if ((data ?? []).length < 1000) break;
        }
        const calc = calcularMedida(ds, c.medida, c.agregado);
        filas.push([r.nombre, r.valor_texto ?? formatoValor(c.medida, r.valor!), calc ? formatoValor(c.medida, calc.valor) : "sin datos", `${MEDIDA.get(c.medida)?.nombre ?? c.medida}, ${c.agregado === "suma" ? "acumulado" : c.agregado}${calc ? ` de ${calc.periodos} período(s)` : ""}`]);
      }
      return { titulo: v.nombre, columnas: ["Indicador", "Declarado", "Calculado", "Cálculo"], filas, nota: filas.length ? undefined : "Ningún indicador está enlazado con las tablas de dotación." };
    }
    case "cartera": {
      const [rs, { data: fs }] = await Promise.all([registros(s, pid, ["cartera"]), s.schema("gestion").from("fuente").select("id, nombre").eq("proyecto_id", pid).eq("entidad", "cartera").order("nombre")]);
      return { titulo: v.nombre, columnas: ["Fuente", "Proyectos", "Filas"], filas: (fs ?? []).map((f) => { const xs = rs.filter((r) => r.fuente_id === f.id); return [f.nombre, xs.reduce((a, r) => a + r.cantidad, 0), xs.length]; }) };
    }
    case "demanda_estado":
    case "demanda_unidad": {
      const fid = parametros.fuente;
      if (!fid) return { titulo: v.nombre, columnas: [], filas: [], nota: "Falta elegir la fuente de demanda." };
      const [{ data: f }, rs, us] = await Promise.all([s.schema("gestion").from("fuente").select("nombre").eq("id", fid).maybeSingle(), registros(s, pid, ["demanda"], fid), nombresUnidad(s, pid)]);
      const total = rs.reduce((a, r) => a + r.cantidad, 0);
      const filas = vista === "demanda_estado"
        ? contar(rs, (r) => r.estado ?? "Sin estado", (r) => r.cantidad)
        : contar(rs.flatMap((r) => (r.unidad_texto ? [{ u: r.unidad_id ? us.get(r.unidad_id)?.nombre ?? r.unidad_texto : r.unidad_texto, c: r.cantidad }] : (r.unidades ?? []).map((u) => ({ u: u.unidad_id ? us.get(u.unidad_id)?.nombre ?? u.texto : u.texto, c: r.cantidad })))), (x) => x.u, (x) => x.c).slice(0, 15);
      return { titulo: `${v.nombre} · ${f?.nombre ?? ""}`, columnas: [vista === "demanda_estado" ? "Estado" : "Unidad", "Requerimientos", "%"], filas: filas.map(([k, n]) => [k, n, pct(n, total)]), nota: `Total: ${num(total, 0)}.${vista === "demanda_unidad" ? " Las 15 unidades con más requerimientos." : ""}` };
    }
    case "normativa_resumen": {
      const rs = await registros(s, pid, ["norma"]);
      const anios = configReglas(config).norma_antigua?.umbral ?? 5;
      const limite = limiteAntiguedad(anios);
      const conFecha = rs.filter((r) => r.fecha);
      const viejas = conFecha.filter((r) => r.fecha! < limite);
      const porCodigo = contar(rs.filter((r) => r.codigo), (r) => r.codigo!.toLowerCase().replace(/\s+/g, ""));
      const dup = porCodigo.filter(([, n]) => n > 1);
      const filas: (string | number)[][] = contar(rs, (r) => r.tipo ?? "Sin tipo").map(([t, n]) => { const xs = conFecha.filter((r) => (r.tipo ?? "Sin tipo") === t); return [t, n, `${xs.filter((r) => r.fecha! < limite).length} de ${xs.length}`]; });
      return { titulo: v.nombre, columnas: ["Tipo", "Documentos", `Con más de ${anios} años`], filas: [...filas, ["Total", rs.length, `${viejas.length} de ${conFecha.length} (${pct(viejas.length, conFecha.length)})`]], nota: dup.length ? `${dup.length} código(s) repetidos en ${dup.reduce((a, [, n]) => a + n, 0)} documentos.` : undefined };
    }
    case "capacidad": {
      const fid = parametros.fuente;
      if (!fid) return { titulo: v.nombre, columnas: [], filas: [], nota: "Falta elegir el estudio." };
      const [{ data: f }, rs, us] = await Promise.all([s.schema("gestion").from("fuente").select("nombre, parametros").eq("id", fid).maybeSingle(), registros(s, pid, ["carga"], fid), nombresUnidad(s, pid)]);
      const hm = Number((f?.parametros as Record<string, number> | undefined)?.horas_mes) || 0;
      return {
        titulo: `${v.nombre} · ${f?.nombre ?? ""}`, columnas: ["Unidad", "Cargo", "Horas al mes", "Piden las horas", "Actuales", "Recomienda"],
        filas: rs.map((r) => [r.unidad_id ? us.get(r.unidad_id)?.nombre ?? r.unidad_texto ?? "—" : r.unidad_texto ?? "—", r.nombre, r.valor === null ? "—" : num(r.valor), r.valor !== null && hm ? Math.ceil(personasRequeridas(r.valor, hm) - 1e-9) : "—", r.cantidad, r.cantidad + Number(r.datos.adicionales ?? 0)]),
        dotacion: [3, 4, 5],
        nota: hm ? `Con ${num(hm)} horas efectivas por persona al mes; las personas que piden las horas se redondean hacia arriba.` : "El estudio no tiene horas efectivas por persona.",
      };
    }
    case "alerta": {
      const { data: a } = parametros.alerta ? await s.schema("evidencia").from("alerta").select("titulo, detalle, estado").eq("id", parametros.alerta).eq("proyecto_id", pid).maybeSingle() : { data: null };
      if (!a) return { titulo: v.nombre, columnas: [], filas: [], nota: "La alerta ya no existe." };
      return { titulo: a.titulo, columnas: [], filas: [], nota: a.detalle ?? undefined };
    }
  }
  return { titulo: v.nombre, columnas: [], filas: [] };
}

type SeccionDB = { id: string; codigo: string; titulo: string; proposito: string | null; estado: EstadoSeccion; orden: number };
type BloqueDB = { id: string; seccion_id: string; orden: number; tipo: string; contenido: Record<string, unknown>; hallazgo_ids: string[] };

/** Arma el entregable con los datos resueltos. Las notas internas solo se incluyen si se piden (nunca al congelar). */
export async function armarEntregable(s: SupabaseClient, p: { id: string; codigo: string; config: Record<string, unknown>; cliente?: { nombre: string } | null }, entregableId: string, mascara: Mascara, incluirNotas: boolean): Promise<EntregableR | null> {
  const e = s.schema("entregables");
  const { data: ent } = await e.from("entregable").select("codigo, titulo").eq("id", entregableId).eq("proyecto_id", p.id).maybeSingle();
  if (!ent) return null;
  const [{ data: secs }, { data: bls }] = await Promise.all([
    e.from("seccion").select("id, codigo, titulo, proposito, estado, orden").eq("entregable_id", entregableId).order("orden").order("codigo"),
    e.from("bloque").select("id, seccion_id, orden, tipo, contenido, hallazgo_ids").eq("proyecto_id", p.id).order("orden").limit(5000),
  ]);
  const secciones = (secs ?? []) as SeccionDB[];
  const idsSec = new Set(secciones.map((x) => x.id));
  const bloques = ((bls ?? []) as BloqueDB[]).filter((b) => idsSec.has(b.seccion_id));
  const idsH = [...new Set(bloques.flatMap((b) => [...(b.hallazgo_ids ?? []), ...(b.tipo === "hallazgo" ? [String(b.contenido.hallazgo_id ?? "")] : [])]).filter(Boolean))];
  const ev = s.schema("evidencia");
  const [{ data: hs }, { data: fs }] = idsH.length ? await Promise.all([
    ev.from("hallazgo").select("id, codigo, titulo, enunciado, dimension, estado, sensible").in("id", idsH),
    ev.from("hallazgo_fuente").select("hallazgo_id, tipo, entrevista_id, t_inicio_s, documento_id, pagina, ubicacion, cita_textual").in("hallazgo_id", idsH),
  ]) : [{ data: [] }, { data: [] }];
  const idsEnt = [...new Set((fs ?? []).map((f) => f.entrevista_id).filter(Boolean))] as string[];
  const idsDoc = [...new Set((fs ?? []).map((f) => f.documento_id).filter(Boolean))] as string[];
  const [{ data: ents }, { data: docs }] = await Promise.all([
    idsEnt.length ? ev.from("entrevista").select("id, codigo, nivel, area").in("id", idsEnt) : Promise.resolve({ data: [] }),
    idsDoc.length ? ev.from("documento").select("id, titulo").in("id", idsDoc) : Promise.resolve({ data: [] }),
  ]);
  const codEnt = new Map((ents ?? []).map((x) => [x.id as string, x.codigo as string]));
  // Lo que ve el cliente nunca lleva código ni minuto: la cita se atribuye según la regla del proyecto.
  const atribucion = String(p.config.atribucion_citas ?? "codigo");
  const atribEnt = new Map((ents ?? []).map((x) => {
    const nivel = x.nivel ? NIVELES[x.nivel as string] ?? String(x.nivel).replace(/_/g, " ") : null;
    const r = atribucion === "nivel" && nivel ? nivel : atribucion === "area" && x.area ? String(x.area) : "Persona entrevistada";
    return [x.id as string, r];
  }));
  const titDoc = new Map((docs ?? []).map((x) => [x.id as string, x.titulo as string]));
  // Solo los hallazgos validados llegan al informe; los demás se ignoran (la regla avisa).
  const H = new Map(((hs ?? []) as { id: string; codigo: string; titulo: string; enunciado: string; dimension: string; estado: string; sensible: boolean }[]).filter((h) => h.estado === "validado").map((h) => [h.id, h]));

  const vistas = new Map<string, TablaDato>();
  const res: SeccionR[] = [];
  for (const sec of secciones) {
    const out: BloqueR[] = [];
    for (const b of bloques.filter((x) => x.seccion_id === sec.id)) {
      if (b.tipo === "texto") out.push({ id: b.id, tipo: "texto", md: String(b.contenido.md ?? ""), hallazgos: (b.hallazgo_ids ?? []).map((id) => H.get(id)).filter(Boolean).map((h) => ({ codigo: h!.codigo, titulo: mascara(h!.titulo) })) });
      else if (b.tipo === "nota_interna") { if (incluirNotas) out.push({ id: b.id, tipo: "nota_interna", md: String(b.contenido.md ?? "") }); }
      else if (b.tipo === "hallazgo") {
        const h = H.get(String(b.contenido.hallazgo_id ?? ""));
        if (!h) continue;
        const citas = h.sensible ? [] : (fs ?? []).filter((f) => f.hallazgo_id === h.id).map((f) => ({
          fuente: f.tipo === "entrevista" ? `${codEnt.get(f.entrevista_id!) ?? "Entrevista"}${f.t_inicio_s !== null ? ` · ${mmss(f.t_inicio_s)}` : ""}` : `${titDoc.get(f.documento_id!) ?? "Documento"}${f.pagina ? ` · p. ${f.pagina}` : f.ubicacion ? ` · ${f.ubicacion}` : ""}`,
          texto: mascara(f.cita_textual),
          cliente: f.tipo === "entrevista" ? atribEnt.get(f.entrevista_id!) ?? "Persona entrevistada" : `${titDoc.get(f.documento_id!) ?? "Documento"}${f.pagina ? ` · p. ${f.pagina}` : ""}`,
        }));
        out.push({ id: b.id, tipo: "hallazgo", codigo: h.codigo, titulo: mascara(h.titulo), enunciado: mascara(h.enunciado), dimension: h.dimension, citas, sensible: h.sensible });
      } else if (b.tipo === "dato") {
        const vista = String(b.contenido.vista ?? ""), parametros = (b.contenido.parametros ?? {}) as Record<string, string>;
        const k = `${vista}|${JSON.stringify(parametros)}`;
        if (!vistas.has(k)) vistas.set(k, await resolverVista(s, p.id, p.config, vista, parametros));
        out.push({ id: b.id, tipo: "dato", tabla: vistas.get(k)! });
      }
    }
    res.push({ codigo: sec.codigo, titulo: sec.titulo, proposito: sec.proposito, estado: sec.estado, bloques: out });
  }
  return { codigo: ent.codigo, titulo: ent.titulo, proyecto: p.codigo, cliente: p.cliente?.nombre ?? null, secciones: res };
}
