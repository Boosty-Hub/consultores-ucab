import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { arbol, unidadesDe } from "@/lib/unidades";
import { compararFuentes, ORIGENES_ASIGNACION, type ElementoP, type Evidencia } from "@/lib/procesos";
import { agregarEjecutor, confirmarPropuestas, cruzarProcesosAhora, decidirAsignacion, eliminarFuente, fijarDueno, marcarManda, proponerConIA, proponerEjecutores } from "./actions";

type Fuente = { id: string; nombre: string; origen: string; manda: boolean; documento_id: string | null; filas: number; actualizado_en: string };
type Proc = ElementoP & { tipo: string | null; dueno_texto: string | null; dueno_unidad_id: string | null; dueno_fijado: boolean; orden: number };
type Asig = { id: string; proceso_id: string; unidad_id: string; rol: string; origen: keyof typeof ORIGENES_ASIGNACION; estado: string; puntaje: number | null; evidencia: Evidencia[]; motivo: string | null };

const NIVELES = ["Macroprocesos", "Procesos", "Subprocesos"];

export default async function Procesos({ params, searchParams }: PageProps<"/p/[codigo]/procesos">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const pr = s.schema("procesos");
  const [unidades, { data: fs }, { data: docs }] = await Promise.all([
    unidadesDe(p.id),
    pr.from("fuente").select("id, nombre, origen, manda, documento_id, filas, actualizado_en").eq("proyecto_id", p.id).order("manda", { ascending: false }).order("nombre"),
    s.schema("evidencia").from("documento").select("id, titulo").eq("proyecto_id", p.id),
  ]);
  const fuentes = (fs ?? []) as Fuente[];
  const ps: Proc[] = [];
  if (fuentes.length) for (let desde = 0; desde < 20_000; desde += 1000) {
    const { data } = await pr.from("proceso").select("id, fuente_id, padre_id, nivel, codigo, nombre, llave, tipo, dueno_texto, dueno_unidad_id, dueno_fijado, orden").eq("proyecto_id", p.id).order("id").range(desde, desde + 999);
    ps.push(...((data ?? []) as Proc[]));
    if ((data ?? []).length < 1000) break;
  }
  const base = fuentes.find((f) => f.manda) ?? null;
  const mios = base ? ps.filter((x) => x.fuente_id === base.id) : [];
  const asig: Asig[] = [];
  if (base) for (let desde = 0; desde < 20_000; desde += 1000) {
    const { data } = await pr.from("asignacion").select("id, proceso_id, unidad_id, rol, origen, estado, puntaje, evidencia, motivo").eq("proyecto_id", p.id).order("id").range(desde, desde + 999);
    asig.push(...((data ?? []) as Asig[]));
    if ((data ?? []).length < 1000) break;
  }
  const ruta = `/p/${p.codigo}/procesos`;
  const edita = rol !== "coordinacion";
  const esPm = rol === "pm" || rol === "socio_admin";
  const titulo = new Map((docs ?? []).map((d) => [d.id, d.titulo as string]));
  const uPorId = new Map(unidades.map((u) => [u.id, u]));
  // Una sola lista de unidades para todos los formularios de la página (un <select> por fila pesaría demasiado).
  const listaUnidades = <datalist id="lista-unidades">{arbol(unidades).filter(({ u }) => u.activa).map(({ u }) => <option key={u.id} value={u.nombre} />)}</datalist>;

  // Árbol de la fuente que manda.
  const porId = new Map(mios.map((x) => [x.id, x]));
  const hijos = new Map<string, Proc[]>();
  for (const x of mios) if (x.padre_id) hijos.set(x.padre_id, [...(hijos.get(x.padre_id) ?? []), x]);
  for (const v of hijos.values()) v.sort((a, b) => a.orden - b.orden);
  const macros = mios.filter((x) => x.nivel === 0).sort((a, b) => a.orden - b.orden);
  const hojasDe = (id: string): Proc[] => { const h = hijos.get(id); return h ? h.flatMap((c) => hojasDe(c.id)) : [porId.get(id)!]; };
  const debajo = (id: string): Proc[] => (hijos.get(id) ?? []).flatMap((h) => [h, ...debajo(h.id)]);
  const macroDe = (x: Proc) => { let c = x, n = 0; while (c.padre_id && n++ < 5) c = porId.get(c.padre_id) ?? c; return c; };
  const asigDe = new Map<string, Asig[]>();
  for (const a of asig) asigDe.set(a.proceso_id, [...(asigDe.get(a.proceso_id) ?? []), a]);
  const confirmado = (id: string) => (asigDe.get(id) ?? []).some((a) => a.estado === "confirmada");
  const propuesto = (id: string) => (asigDe.get(id) ?? []).some((a) => a.estado === "propuesta");
  const hojasTodas = macros.flatMap((m) => hojasDe(m.id));

  const verId = typeof sp.ver === "string" ? sp.ver : "";
  const macroSel = typeof sp.macro === "string" && porId.has(sp.macro) ? porId.get(sp.macro)! : verId && porId.has(verId) ? macroDe(porId.get(verId)!) : null;
  const n = [0, 1, 2].map((k) => mios.filter((x) => x.nivel === k).length);
  const conDueno = mios.filter((x) => x.dueno_unidad_id).length, conTexto = mios.filter((x) => x.dueno_texto || x.dueno_fijado).length;
  const pendientes = asig.filter((a) => a.estado === "propuesta").length;

  const Dueno = ({ x }: { x: Proc }) => x.dueno_unidad_id
    ? <Link href={`/p/${p.codigo}/unidades/${x.dueno_unidad_id}`} className="hover:text-accent">{uPorId.get(x.dueno_unidad_id)?.nombre ?? "—"}</Link>
    : x.dueno_texto ? <span className="text-warn" title="No está en el catálogo de unidades">{x.dueno_texto}</span> : <span className="text-muted">—</span>;
  const oculto = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  const rutaMacro = macroSel ? `${ruta}?macro=${macroSel.id}` : ruta;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      {edita && macroSel && listaUnidades}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Procesos</h2>
          <p className="text-sm text-muted">
            Mapa e inventario de procesos (macroproceso, proceso y subproceso), cada fuente por separado, y la matriz de quién es dueño y quién ejecuta. La fuente que manda es la base de la matriz; las demás se comparan con ella.
            Las propuestas de ejecutor salen de cruzar cada elemento con las funciones de las descripciones de cargo (o de la IA): proponen, el equipo decide.
          </p>
        </div>
        {edita && (
          <div className="flex flex-wrap gap-2">
            <Link href={`${ruta}/importar`} className="btn">Importar fuente</Link>
            <form action={cruzarProcesosAhora}>{oculto("ruta", rutaMacro)}{oculto("proyecto_id", p.id)}<button className="btn-ghost" disabled={!ps.length}>Volver a cruzar con Unidades</button></form>
          </div>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Kpi valor={base ? `${n[0]} · ${n[1]} · ${n[2]}` : "—"} etiqueta="Macroprocesos · procesos · subprocesos" nota={base ? `según ${base.nombre}` : undefined} />
        <Kpi valor={conTexto ? `${Math.round((conDueno / conTexto) * 100)} %` : "—"} etiqueta="Dueños reconocidos en la estructura" nota={conTexto ? `${conDueno} de ${conTexto}` : undefined} />
        <Kpi valor={hojasTodas.length ? `${hojasTodas.filter((x) => confirmado(x.id)).length} de ${hojasTodas.length}` : "—"} etiqueta="Con ejecutor confirmado" />
        <Kpi valor={pendientes} etiqueta="Propuestas por revisar" />
      </div>

      {base && edita && (
        <div className="card flex flex-wrap items-end gap-3 p-4 text-sm">
          <form action={proponerEjecutores} className="flex flex-wrap items-end gap-2">
            {oculto("ruta", rutaMacro)}{oculto("proyecto_id", p.id)}
            <label className="flex flex-col gap-1 text-xs text-muted">Parecido mínimo
              <select name="umbral" defaultValue="0.5" className="input w-28"><option value="0.4">0,4 (más propuestas)</option><option value="0.5">0,5</option><option value="0.6">0,6</option><option value="0.7">0,7 (más exigente)</option></select>
            </label>
            <button className="btn-ghost">Proponer por cruce con las descripciones de cargo</button>
          </form>
          <form action={proponerConIA}>
            {oculto("ruta", rutaMacro)}{oculto("proyecto_id", p.id)}{oculto("macro", macroSel?.id ?? "")}
            <button className="btn-ghost">{macroSel ? "Proponer con IA (este macroproceso)" : "Proponer con IA"}</button>
          </form>
          <p className="basis-full text-xs text-muted">El cruce busca, entre las unidades que dependen del dueño, la que tiene funciones de cargo más parecidas al nombre del elemento. Rehacerlo no toca lo confirmado ni lo descartado.</p>
        </div>
      )}

      {base && !macroSel && (
        <Seccion titulo={`Matriz por macroproceso · ${base.nombre}`}>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr className="border-b border-line"><th className="px-3 py-2">Macroproceso</th><th className="px-3 py-2">Dueños</th><th className="px-3 py-2 text-right">Elementos</th><th className="px-3 py-2 text-right">Confirmados</th><th className="px-3 py-2 text-right">Con propuesta</th><th className="px-3 py-2 text-right">Sin nada</th></tr>
              </thead>
              <tbody className="divide-y divide-line">
                {macros.map((m) => {
                  const hs = hojasDe(m.id);
                  const duenos = [...new Set([m, ...debajo(m.id)].map((x) => (x.dueno_unidad_id ? uPorId.get(x.dueno_unidad_id)?.nombre : x.dueno_texto)).filter(Boolean))];
                  const c = hs.filter((x) => confirmado(x.id)).length, pp = hs.filter((x) => !confirmado(x.id) && propuesto(x.id)).length;
                  return (
                    <tr key={m.id}>
                      <td className="px-3 py-2"><Link className="hover:text-accent" href={`${ruta}?macro=${m.id}`}>{m.codigo} {m.nombre} ›</Link></td>
                      <td className="max-w-xs px-3 py-2 text-xs text-muted">{duenos.slice(0, 3).join(" · ")}{duenos.length > 3 ? ` y ${duenos.length - 3} más` : ""}</td>
                      <td className="px-3 py-2 text-right font-mono">{hs.length}</td>
                      <td className="px-3 py-2 text-right font-mono text-ok">{c || "—"}</td>
                      <td className="px-3 py-2 text-right font-mono">{pp || "—"}</td>
                      <td className={`px-3 py-2 text-right font-mono ${hs.length - c - pp ? "text-warn" : ""}`}>{hs.length - c - pp || "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Seccion>
      )}

      {base && macroSel && (() => {
        const filas = [macroSel, ...debajo(macroSel.id)];
        const listas = filas.flatMap((x) => (asigDe.get(x.id) ?? []).filter((a) => a.estado === "propuesta" && (a.puntaje ?? 1) >= 0.7)).map((a) => a.id);
        return (
          <Seccion titulo={`${macroSel.codigo} ${macroSel.nombre}`} accion={<Link href={ruta} className="text-xs text-accent">← Todos los macroprocesos</Link>}>
            {edita && listas.length > 0 && (
              <form action={confirmarPropuestas} className="flex items-center gap-2 text-sm">
                {oculto("ruta", rutaMacro)}{oculto("proyecto_id", p.id)}{oculto("ids", listas.join(","))}
                <button className="btn-ghost py-1 text-xs">Confirmar las {listas.length} propuestas con parecido de 0,7 o más</button>
              </form>
            )}
            <div className="card divide-y divide-line">
              {filas.map((x) => {
                const as = (asigDe.get(x.id) ?? []).sort((a, b) => (a.estado === b.estado ? (b.puntaje ?? 0) - (a.puntaje ?? 0) : a.estado === "confirmada" ? -1 : 1));
                const esHoja = !hijos.has(x.id);
                return (
                  <div key={x.id} id={`p-${x.id}`} className={`flex flex-col gap-2 px-4 py-3 ${x.id === verId ? "bg-accent-soft" : ""}`} style={{ paddingLeft: `${1 + x.nivel * 1.25}rem` }}>
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span className={x.nivel === 0 ? "font-semibold" : x.nivel === 1 ? "font-medium" : ""}><span className="font-mono text-xs text-muted">{x.codigo}</span> {x.nombre}{x.tipo && <span className="ml-2"><Chip>{x.tipo}</Chip></span>}</span>
                      <span className="text-xs">Dueño: <Dueno x={x} />{x.dueno_fijado && <span className="text-muted"> (fijado a mano)</span>}</span>
                    </div>
                    {esHoja && (
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <span className="text-muted">Ejecuta:</span>
                        {!as.filter((a) => a.estado !== "descartada").length && <span className="text-warn">sin ejecutor</span>}
                        {as.filter((a) => a.estado !== "descartada").map((a) => (
                          <details key={a.id} className="group">
                            <summary className="cursor-pointer list-none">
                              <Chip tono={a.estado === "confirmada" ? "ok" : "info"}>{uPorId.get(a.unidad_id)?.nombre ?? "—"}{a.rol === "participa" ? " (participa)" : ""}{a.estado === "propuesta" ? ` · propuesta${a.puntaje !== null ? ` ${String(a.puntaje).replace(".", ",")}` : ""}` : ""}</Chip>
                            </summary>
                            <div className="mt-2 flex max-w-2xl flex-col gap-2 rounded-lg border border-line p-3">
                              <span className="text-muted">Origen: {ORIGENES_ASIGNACION[a.origen]}{a.motivo ? ` · ${a.motivo}` : ""}</span>
                              {a.evidencia.map((e, i) => <span key={i}><Link className="font-medium hover:text-accent" href={`/p/${p.codigo}/cargos/${e.cargo_id}`}>{e.titulo}</Link>: {e.texto}</span>)}
                              {edita && (
                                <div className="flex gap-2">
                                  {a.estado !== "confirmada" && <form action={decidirAsignacion}>{oculto("ruta", `${rutaMacro}#p-${x.id}`)}{oculto("id", a.id)}{oculto("estado", "confirmada")}<button className="btn-ghost py-1 text-xs text-ok">Confirmar</button></form>}
                                  <form action={decidirAsignacion}>{oculto("ruta", `${rutaMacro}#p-${x.id}`)}{oculto("id", a.id)}{oculto("estado", "descartada")}<button className="btn-ghost py-1 text-xs text-bad">{a.estado === "confirmada" ? "Quitar" : "Descartar"}</button></form>
                                </div>
                              )}
                            </div>
                          </details>
                        ))}
                        {as.some((a) => a.estado === "descartada") && <span className="text-muted">({as.filter((a) => a.estado === "descartada").length} descartada(s))</span>}
                      </div>
                    )}
                    {edita && (
                      <details className="text-xs">
                        <summary className="cursor-pointer text-muted hover:text-fg">{esHoja ? "Agregar ejecutor o corregir dueño" : "Corregir dueño"}</summary>
                        <div className="mt-2 flex flex-wrap gap-4">
                          {esHoja && (
                            <form action={agregarEjecutor} className="flex flex-wrap items-center gap-2">
                              {oculto("ruta", `${rutaMacro}#p-${x.id}`)}{oculto("proyecto_id", p.id)}{oculto("proceso_id", x.id)}
                              <input name="unidad" list="lista-unidades" required className="input max-w-xs" placeholder="Unidad que ejecuta…" aria-label="Unidad que ejecuta" />
                              <select name="rol" className="input w-28" aria-label="Rol"><option value="ejecuta">Ejecuta</option><option value="participa">Participa</option></select>
                              <button className="btn-ghost py-1 text-xs">Agregar</button>
                            </form>
                          )}
                          <form action={fijarDueno} className="flex flex-wrap items-center gap-2">
                            {oculto("ruta", `${rutaMacro}#p-${x.id}`)}{oculto("proyecto_id", p.id)}{oculto("id", x.id)}
                            <input name="unidad" list="lista-unidades" className="input max-w-xs" defaultValue={x.dueno_fijado && x.dueno_unidad_id ? uPorId.get(x.dueno_unidad_id)?.nombre ?? "" : ""} placeholder="Vacío: el dueño que dice la fuente" aria-label="Dueño" />
                            <button className="btn-ghost py-1 text-xs">Guardar dueño</button>
                          </form>
                        </div>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
          </Seccion>
        );
      })()}

      <Seccion titulo={`Fuentes (${fuentes.length})`}>
        {fuentes.length ? (
          <div className="card divide-y divide-line">
            {fuentes.map((f) => {
              const suyos = ps.filter((x) => x.fuente_id === f.id);
              const d = base && !f.manda ? compararFuentes(mios, suyos) : null;
              return (
                <div key={f.id} id={`f-${f.id}`} className="flex flex-col gap-2 px-4 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-medium">{f.nombre}</span> {f.manda && <Chip tono="acc">manda</Chip>}
                      <span className="block text-xs text-muted">
                        {f.origen === "tabla" ? "Tabla" : "Lista"}{f.documento_id ? ` · ${titulo.get(f.documento_id) ?? "documento"}` : ""} · {[0, 1, 2].map((k) => `${suyos.filter((x) => x.nivel === k).length} ${NIVELES[k].toLowerCase()}`).join(", ")} · {new Date(f.actualizado_en).toLocaleDateString("es-VE", { timeZone: "America/Caracas" })}
                      </span>
                    </div>
                    {edita && (
                      <div className="flex shrink-0 flex-wrap gap-2">
                        {!f.manda && <form action={marcarManda}>{oculto("ruta", ruta)}{oculto("id", f.id)}{oculto("proyecto_id", p.id)}<button className="btn-ghost py-1 text-xs">Que mande esta</button></form>}
                        <Link href={`${ruta}/importar?fuente=${f.id}`} className="btn-ghost py-1 text-xs">Volver a leer</Link>
                        {esPm && <form action={eliminarFuente}>{oculto("ruta", ruta)}{oculto("id", f.id)}<button className="btn-ghost py-1 text-xs text-bad">Eliminar</button></form>}
                      </div>
                    )}
                  </div>
                  {d && (
                    <details className="text-xs">
                      <summary className="cursor-pointer">
                        Frente a «{base!.nombre}» (niveles {d.comparados.map((k) => NIVELES[k].toLowerCase()).join(", ") || "—"}): <b>{d.soloEnOtra.length}</b> solo aquí · <b>{d.soloEnBase.length}</b> solo en la que manda · <b>{d.otroPadre.length}</b> en otro padre
                      </summary>
                      <div className="mt-2 grid gap-3 sm:grid-cols-3">
                        {([["Solo en esta fuente", d.soloEnOtra.map((x) => x.ruta)], ["Solo en la que manda", d.soloEnBase.map((x) => x.ruta)], ["Cuelgan de otro padre", d.otroPadre.map((x) => `${x.nombre}: ${x.base} → ${x.otra}`)]] as const).map(([t, xs]) => (
                          <div key={t}><b>{t}</b><ul className="mt-1 list-disc pl-4 text-muted">{xs.slice(0, 40).map((r) => <li key={r}>{r}</li>)}{xs.length > 40 && <li>y {xs.length - 40} más</li>}{!xs.length && <li>ninguno</li>}</ul></div>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <div className="card p-5 text-sm text-muted">Todavía no hay procesos. Sube el inventario (Excel) o el mapa en Documentos y usa «Importar fuente».</div>
        )}
      </Seccion>
    </>
  );
}
