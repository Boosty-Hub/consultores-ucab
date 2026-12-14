import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { agregar, formatoValor, MEDIDA, MEDIDAS } from "@/lib/dotacion";
import { arbol, unidadesDe } from "@/lib/unidades";
import { cruzarDotacionAhora, eliminarImportacion, eliminarPlantillaTabla } from "./actions";

type Dato = { importacion_id: string; periodo: string | null; unidad_id: string | null; unidad_exacta: boolean; medida: string; valor: number };
type Imp = { id: string; documento_id: string; hojas: string[]; filas: number; ignoradas: number; errores: number; totales_control: Record<string, number>; actualizado_en: string };

export default async function Dotacion({ params, searchParams }: PageProps<"/p/[codigo]/dotacion">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const org = s.schema("org");
  const [unidades, { data: imps }, { data: docs }, { data: pls }] = await Promise.all([
    unidadesDe(p.id),
    org.from("importacion_tabla").select("id, documento_id, hojas, filas, ignoradas, errores, totales_control, actualizado_en").eq("proyecto_id", p.id).order("actualizado_en", { ascending: false }),
    s.schema("evidencia").from("documento").select("id, titulo").eq("proyecto_id", p.id),
    org.from("plantilla_importacion").select("id, nombre").eq("proyecto_id", p.id).eq("tipo", "tabla_dotacion").order("nombre"),
  ]);
  const lecturas = (imps ?? []) as Imp[];
  const datos: Dato[] = [];
  if (lecturas.length) for (let desde = 0; desde < 50_000; desde += 1000) {
    const { data } = await org.from("dato_dotacion").select("importacion_id, periodo, unidad_id, unidad_exacta, medida, valor").eq("proyecto_id", p.id).order("id").range(desde, desde + 999);
    datos.push(...((data ?? []) as Dato[]).map((d) => ({ ...d, valor: Number(d.valor) })));
    if ((data ?? []).length < 1000) break;
  }
  const titulo = new Map((docs ?? []).map((d) => [d.id, d.titulo as string]));
  const nombreLectura = (l: Imp) => `${titulo.get(l.documento_id) ?? "Tabla"}${l.hojas.length === 1 ? ` · ${l.hojas[0]}` : ` · ${l.hojas.length} hojas`}`;
  const ruta = `/p/${p.codigo}/dotacion`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";

  const porId = new Map(unidades.map((u) => [u.id, u]));
  const unidadSel = typeof sp.unidad === "string" && porId.has(sp.unidad) ? sp.unidad : "";
  const periodos = [...new Set(datos.map((d) => d.periodo).filter((x): x is string => !!x))];
  const perSel = typeof sp.periodo === "string" && periodos.includes(sp.periodo) ? sp.periodo : "";

  // Agrupación: sin unidad elegida, al nivel más general que traen las tablas (cada dato cuenta en su ancestro más
  // alto que tenga datos propios); con una elegida, por sus dependientes directos.
  const conDatos = new Set(datos.map((d) => d.unidad_id).filter((x): x is string => !!x));
  const grupoDe = (id: string) => {
    let cur = porId.get(id), n = 0;
    if (unidadSel) {
      while (cur && cur.id !== unidadSel && cur.padre_id !== unidadSel && n++ < 30) cur = cur.padre_id ? porId.get(cur.padre_id) : undefined;
      return cur && (cur.id === unidadSel || cur.padre_id === unidadSel) ? cur.id : null;
    }
    let g = id;
    while (cur && n++ < 30) { if (conDatos.has(cur.id)) g = cur.id; cur = cur.padre_id ? porId.get(cur.padre_id) : undefined; }
    return g;
  };
  const visibles = datos.filter((d) => (!perSel || d.periodo === perSel) && (!unidadSel || (d.unidad_id && grupoDe(d.unidad_id))));
  const columnas = lecturas.flatMap((l) => [...new Set(visibles.filter((d) => d.importacion_id === l.id).map((d) => d.medida))]
    .filter((m) => MEDIDA.get(m)?.tipo !== "tasa").sort((a, b) => MEDIDAS.findIndex((x) => x.clave === a) - MEDIDAS.findIndex((x) => x.clave === b))
    .map((m) => ({ l, m })));
  const grupos = new Map<string, Dato[]>();
  for (const d of visibles) { const g = d.unidad_id ? grupoDe(d.unidad_id) ?? "" : ""; grupos.set(g, [...(grupos.get(g) ?? []), d]); }
  const orden = arbol(unidades).map((f) => f.u.id).filter((id) => grupos.has(id));
  if (grupos.has("")) orden.push("");
  const celda = (ds: Dato[], l: Imp, m: string) => agregar(ds.filter((d) => d.importacion_id === l.id && d.medida === m))[m];
  const sinUnidad = datos.filter((d) => !d.unidad_id).length;
  const aprox = datos.filter((d) => d.unidad_id && !d.unidad_exacta).length;
  const filtro = (k: string, v: string) => { const u = new URLSearchParams(); if (unidadSel) u.set("unidad", unidadSel); if (perSel) u.set("periodo", perSel); if (v) u.set(k, v); else u.delete(k); const t = u.toString(); return t ? `${ruta}?${t}` : ruta; };
  const sel = unidadSel ? porId.get(unidadSel) : undefined;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Dotación</h2>
          <p className="text-sm text-muted">
            Plazas, personas y movimientos por unidad y cargo, leídos de las tablas del cliente (Excel o CSV) con el mapeo de columnas que define el equipo. Cada tabla se muestra por separado: dos fuentes no se suman entre sí, se comparan.
          </p>
        </div>
        {edita && (
          <div className="flex flex-wrap gap-2">
            <Link href={`${ruta}/importar`} className="btn">Importar tabla</Link>
            <form action={cruzarDotacionAhora}>
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="proyecto_id" value={p.id} />
              <button className="btn-ghost" disabled={!datos.length}>Volver a cruzar con Unidades</button>
            </form>
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi valor={lecturas.length} etiqueta="Tablas leídas" />
        <Kpi valor={datos.length} etiqueta="Datos" />
        <Kpi valor={datos.length ? `${Math.round(((datos.length - sinUnidad) / datos.length) * 100)} %` : "—"} etiqueta="Con unidad" nota={aprox ? `${aprox} en una unidad superior` : undefined} />
        <Kpi valor={periodos.length || "—"} etiqueta="Períodos" />
      </div>

      {lecturas.length > 0 && (
        <>
          <form className="flex flex-wrap items-center gap-2" action={ruta}>
            <select name="unidad" defaultValue={unidadSel} className="input max-w-xs" aria-label="Unidad">
              <option value="">Toda la organización</option>
              {arbol(unidades).map(({ u, nivel }) => <option key={u.id} value={u.id}>{`${"  ".repeat(nivel)}${u.nombre}`}</option>)}
            </select>
            <select name="periodo" defaultValue={perSel} className="input max-w-[12rem]" aria-label="Período">
              <option value="">Todos los períodos</option>
              {periodos.map((x) => <option key={x} value={x}>{x}</option>)}
            </select>
            <button className="btn-ghost">Filtrar</button>
            {sel && <Link className="text-xs text-accent" href={sel.padre_id ? filtro("unidad", sel.padre_id) : filtro("unidad", "")}>← Subir un nivel</Link>}
          </form>

          <Seccion titulo={sel ? `Dentro de ${sel.nombre}` : "Por unidad, al nivel más general que traen las tablas"}>
            {columnas.length ? (
              <div className="card overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted">
                    <tr className="border-b border-line">
                      <th className="px-3 py-2">Unidad</th>
                      {columnas.map(({ l, m }) => <th key={`${l.id}:${m}`} className="px-3 py-2 text-right"><span className="block">{MEDIDA.get(m)?.nombre}</span><span className="block max-w-[12rem] truncate font-normal" title={nombreLectura(l)}>{nombreLectura(l)}</span></th>)}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {orden.map((g) => {
                      const ds = grupos.get(g) ?? [];
                      const u = g ? porId.get(g) : undefined;
                      const tieneHijos = u && g !== unidadSel && unidades.some((x) => x.padre_id === g);
                      return (
                        <tr key={g || "sin"}>
                          <td className="px-3 py-2">
                            {u ? (tieneHijos ? <Link className="hover:text-accent" href={filtro("unidad", g)}>{u.nombre} ›</Link> : <Link className="hover:text-accent" href={`/p/${p.codigo}/unidades/${g}`}>{u.nombre}</Link>) : <span className="text-warn">Sin unidad del catálogo</span>}
                            {g && g === unidadSel && <span className="ml-1 text-xs text-muted">(directo)</span>}
                          </td>
                          {columnas.map(({ l, m }) => { const a = celda(ds, l, m); return <td key={`${l.id}:${m}`} className="px-3 py-2 text-right font-mono">{a ? formatoValor(m, a.valor) : <span className="text-muted">—</span>}</td>; })}
                        </tr>
                      );
                    })}
                    <tr className="font-medium">
                      <td className="px-3 py-2">Total</td>
                      {columnas.map(({ l, m }) => { const a = celda(visibles, l, m); return <td key={`${l.id}:${m}`} className="px-3 py-2 text-right font-mono">{a ? formatoValor(m, a.valor) : "—"}</td>; })}
                    </tr>
                  </tbody>
                </table>
                <p className="px-3 pb-3 pt-1 text-xs text-muted">Egresos e ingresos se suman entre períodos; plazas, vacantes y personas son una foto: con varios períodos se muestra su promedio. Las tasas se ven en el detalle de cada tabla.</p>
              </div>
            ) : <div className="card p-5 text-sm text-muted">No hay cifras con ese filtro.</div>}
          </Seccion>
        </>
      )}

      <Seccion titulo={`Tablas leídas (${lecturas.length})`}>
        {lecturas.length ? (
          <div className="card divide-y divide-line">
            {lecturas.map((l) => {
              const propios = datos.filter((d) => d.importacion_id === l.id);
              const ag = agregar(propios);
              const tasas = [...new Set(propios.filter((d) => MEDIDA.get(d.medida)?.tipo === "tasa").map((d) => d.medida))];
              return (
                <div key={l.id} id={`t-${l.id}`} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <span className="font-medium">{titulo.get(l.documento_id) ?? "Tabla"}</span>
                    <span className="block text-xs text-muted">
                      {l.hojas.length === 1 ? `Hoja ${l.hojas[0]}` : `${l.hojas.length} hojas: ${l.hojas.slice(0, 6).join(", ")}${l.hojas.length > 6 ? "…" : ""}`} · {l.filas} fila(s){l.ignoradas ? ` · ${l.ignoradas} saltada(s)` : ""}{l.errores ? ` · ${l.errores} celda(s) no numéricas` : ""} · {new Date(l.actualizado_en).toLocaleDateString("es-VE", { timeZone: "America/Caracas" })}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      {Object.entries(ag).map(([m, a]) => {
                        const t = l.totales_control?.[m];
                        return <span key={m}>{MEDIDA.get(m)?.nombre}: <b>{formatoValor(m, a.valor)}</b>{a.periodos > 1 ? ` (prom. de ${a.periodos})` : ""}{t !== undefined && <span className={Math.abs(t - a.valor) < 1e-6 ? "text-ok" : "text-bad"}> · total del archivo {formatoValor(m, t)}</span>}</span>;
                      })}
                      {tasas.map((m) => {
                        const vs = propios.filter((d) => d.medida === m);
                        return <span key={m}>{MEDIDA.get(m)?.nombre}: {vs.length} valor(es), de {formatoValor(m, Math.min(...vs.map((d) => d.valor)))} a {formatoValor(m, Math.max(...vs.map((d) => d.valor)))}</span>;
                      })}
                    </span>
                  </div>
                  {edita && (
                    <div className="flex shrink-0 gap-2">
                      <Link href={`${ruta}/importar?doc=${l.documento_id}`} className="btn-ghost py-1 text-xs">Volver a leer</Link>
                      {esPm && (
                        <form action={eliminarImportacion}>
                          <input type="hidden" name="ruta" value={ruta} />
                          <input type="hidden" name="id" value={l.id} />
                          <button className="btn-ghost py-1 text-xs text-bad">Eliminar</button>
                        </form>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card p-5 text-sm text-muted">Todavía no hay tablas leídas. Sube el Excel (conteo de personal, rotación, vacantes…) en Documentos y usa «Importar tabla».</div>
        )}
      </Seccion>

      {!!pls?.length && (
        <Seccion titulo={`Plantillas de mapeo (${pls.length})`}>
          <div className="card divide-y divide-line">
            {pls.map((x) => (
              <div key={x.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                <span>{x.nombre}</span>
                {esPm && (
                  <form action={eliminarPlantillaTabla}>
                    <input type="hidden" name="ruta" value={ruta} />
                    <input type="hidden" name="id" value={x.id} />
                    <button className="btn-ghost py-1 text-xs text-bad">Eliminar</button>
                  </form>
                )}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted">Se eligen en el importador y viajan con los catálogos cuando otro proyecto copia de este.</p>
        </Seccion>
      )}
    </>
  );
}
