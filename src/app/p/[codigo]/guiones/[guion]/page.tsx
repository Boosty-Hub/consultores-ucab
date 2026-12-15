import Link from "next/link";
import { Modal } from "@/components/Modal";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { NIVELES, dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { adjuntarDocumento, agregarPreguntas, cambiarEstadoGuion, crearSeccion, editarPregunta, eliminarSeccion } from "../actions";

type Cob = { pregunta_id: string; estado: string };

function BarraCobertura({ cob, total }: { cob: Cob[]; total: number }) {
  if (!total) return <span className="text-xs text-muted">Sin entrevistas</span>;
  const c = cob.filter((x) => x.estado === "cubierta").length;
  const pa = cob.filter((x) => x.estado === "parcial").length;
  return (
    <div className="flex items-center gap-2" title={`${c} cubierta(s), ${pa} parcial(es) de ${total} entrevista(s)`}>
      <div className="flex h-2 w-24 overflow-hidden rounded-full bg-surface-2">
        <span style={{ width: `${(c / total) * 100}%`, background: "var(--ok)" }} />
        <span style={{ width: `${(pa / total) * 100}%`, background: "var(--warn)" }} />
      </div>
      <span className="font-mono text-xs text-muted tabular">{c}/{total}</span>
    </div>
  );
}

export default async function Guion({ params, searchParams }: PageProps<"/p/[codigo]/guiones/[guion]">) {
  const { codigo, guion: guionId } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const puedeEditar = rol !== "coordinacion";
  const s = await supa();
  const { data: g } = await s.schema("evidencia").from("guion").select("id, codigo, nombre, nivel, version, estado, objetivo, documento_id").eq("id", guionId).eq("proyecto_id", p.id).maybeSingle();
  if (!g) notFound();
  const [{ data: secciones }, { data: preguntas }, { data: ents }, { data: docs }] = await Promise.all([
    s.schema("evidencia").from("guion_seccion").select("id, orden, titulo, dimension").eq("guion_id", g.id).order("orden"),
    s.schema("evidencia").from("pregunta").select("id, seccion_id, orden, texto, critica, dimension").eq("proyecto_id", p.id).order("orden"),
    s.schema("evidencia").from("entrevista").select("id, codigo, estado").eq("guion_id", g.id),
    s.schema("evidencia").from("documento").select("id, titulo, nombre_archivo, categoria").eq("proyecto_id", p.id).order("creado_en", { ascending: false }),
  ]);
  const doc = (docs ?? []).find((d) => d.id === g.documento_id);
  const entIds = (ents ?? []).filter((e) => e.estado !== "cancelada").map((e) => e.id);
  const { data: cobertura } = entIds.length
    ? await s.schema("evidencia").from("entrevista_cobertura").select("pregunta_id, estado").in("entrevista_id", entIds)
    : { data: [] as Cob[] };
  const secIds = (secciones ?? []).map((x) => x.id);
  const Q = (preguntas ?? []).filter((q) => secIds.includes(q.seccion_id));
  const ruta = `/p/${p.codigo}/guiones/${g.id}`;
  const criticas = Q.filter((q) => q.critica);
  const cobCriticas = (cobertura ?? []).filter((c) => criticas.some((q) => q.id === c.pregunta_id) && c.estado === "cubierta").length;

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href={`/p/${p.codigo}/guiones`} className="text-xs text-muted">Guiones /</Link>
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-sm text-accent">{g.codigo} · v{g.version}</span>
          <h2 className="font-display text-xl font-semibold">{g.nombre}</h2>
          <Chip>{NIVELES[g.nivel] ?? g.nivel}</Chip>
          <Chip tono={g.estado === "vigente" ? "ok" : g.estado === "borrador" ? "warn" : "muted"}>{g.estado}</Chip>
        </div>
        {g.objetivo && <p className="max-w-3xl text-sm text-muted">{g.objetivo}</p>}
        <p className="text-sm text-muted">
          {secciones?.length ?? 0} bloques · {Q.length} preguntas · {criticas.length} críticas · usado en {entIds.length} entrevista(s)
          {entIds.length > 0 && criticas.length > 0 && ` · cobertura de críticas ${Math.round((cobCriticas / (criticas.length * entIds.length)) * 100)} %`}
        </p>
        {puedeEditar && (
          <form action={cambiarEstadoGuion} className="flex flex-wrap gap-2">
            <input type="hidden" name="ruta" value={ruta} />
            <input type="hidden" name="id" value={g.id} />
            {g.estado !== "vigente" && <button name="estado" value="vigente" className="btn" type="submit">Marcar vigente</button>}
            {g.estado === "vigente" && <button name="estado" value="borrador" className="btn-ghost" type="submit">Volver a borrador</button>}
            {g.estado !== "retirado" && <button name="estado" value="retirado" className="btn-ghost" type="submit">Retirar</button>}
          </form>
        )}
        {puedeEditar && (
          <div>
            <Modal boton="Nuevo bloque" titulo="Nuevo bloque del guion">
          <form action={crearSeccion} className="flex flex-col gap-3">
            <input type="hidden" name="ruta" value={ruta} />
            <input type="hidden" name="guion_id" value={g.id} />
            <input type="hidden" name="proyecto_id" value={p.id} />
            <input name="titulo" required className="input" placeholder="p. ej. Estructura y capacidad" aria-label="Título del bloque" />
            <select name="dimension" className="input" defaultValue="" aria-label="Dimensión">
              <option value="">Sin dimensión</option>
              {dimensionesDe(p).map((k) => <option key={k} value={k}>{etiquetaDimension(k, p)}</option>)}
            </select>
            <button className="btn self-start" type="submit">Agregar bloque</button>
          </form>
          <p className="text-xs text-muted">Cada bloque es también la unidad del semáforo de tono en la minuta.</p>
            </Modal>
          </div>
        )}
      </div>
      <Aviso ok={sp.ok} error={sp.error} />

      <Seccion titulo="Documento del guion">
        <div className="card flex flex-col gap-3 p-5">
          {doc ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm">{doc.titulo} <span className="text-xs text-muted">· {doc.nombre_archivo}</span></span>
              <a href={`${ruta}/documento`} target="_blank" rel="noopener" className="btn-ghost py-1">Abrir en otra pestaña</a>
            </div>
          ) : (
            <p className="text-sm text-muted">Si el guion se trabajó como documento (HTML, PDF), súbelo en Documentos y adjúntalo aquí: queda dentro del proyecto, visible solo para quien tiene acceso.</p>
          )}
          {doc && <iframe src={`${ruta}/documento`} title={`Documento del guion ${g.codigo}`} sandbox="allow-scripts allow-popups" className="h-[70vh] w-full rounded-md border border-line bg-white" />}
          {puedeEditar && (
            <form action={adjuntarDocumento} className="flex flex-wrap gap-2 border-t border-line pt-3">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="id" value={g.id} />
              <select name="documento_id" defaultValue={g.documento_id ?? ""} className="input min-w-0 flex-1" aria-label="Documento del proyecto">
                <option value="">Sin documento</option>
                {(docs ?? []).map((d) => <option key={d.id} value={d.id}>{d.titulo} ({d.categoria === "proyecto" ? "del proyecto" : "del cliente"})</option>)}
              </select>
              <button className="btn-ghost py-1">{doc ? "Cambiar" : "Adjuntar"}</button>
            </form>
          )}
        </div>
      </Seccion>

      {(secciones ?? []).map((sec) => {
        const qs = Q.filter((q) => q.seccion_id === sec.id);
        return (
          <Seccion key={sec.id} titulo={`${sec.orden}. ${sec.titulo}`}
            accion={<div className="flex items-center gap-2">{sec.dimension && <Chip tono="acc">{etiquetaDimension(sec.dimension, p)}</Chip>}
              {puedeEditar && (
                <Modal boton="Agregar preguntas" titulo={`Agregar preguntas a «${sec.titulo}»`} principal={false} claseBoton="py-1 text-xs">
                <form action={agregarPreguntas} className="flex flex-col gap-2">
                  <input type="hidden" name="ruta" value={ruta} />
                  <input type="hidden" name="seccion_id" value={sec.id} />
                  <input type="hidden" name="proyecto_id" value={p.id} />
                  <textarea name="preguntas" rows={8} className="input text-sm" aria-label={`Agregar preguntas a ${sec.titulo}`}
                    placeholder={"Pega una o varias preguntas, una por línea.\n* Empieza con asterisco las críticas."} />
                  <button className="btn self-start" type="submit">Agregar preguntas</button>
                </form>
                </Modal>
              )}
              {puedeEditar && (
                <form action={eliminarSeccion}>
                  <input type="hidden" name="ruta" value={ruta} />
                  <input type="hidden" name="id" value={sec.id} />
                  <button className="text-xs text-bad" type="submit">Eliminar bloque</button>
                </form>
              )}</div>}>
            <div className="card divide-y divide-line">
              {qs.map((q, i) => (
                <div key={q.id} className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center">
                  <span className="w-8 shrink-0 font-mono text-xs text-muted">{sec.orden}.{i + 1}</span>
                  <div className="min-w-0 flex-1">
                    {puedeEditar ? (
                      <form action={editarPregunta} className="flex gap-2">
                        <input type="hidden" name="ruta" value={ruta} />
                        <input type="hidden" name="id" value={q.id} />
                        <input type="hidden" name="accion" value="texto" />
                        <input name="texto" defaultValue={q.texto} className="input border-transparent bg-transparent px-1 hover:border-line focus:border-line" aria-label={`Pregunta ${sec.orden}.${i + 1}`} />
                      </form>
                    ) : <span className="text-sm">{q.texto}</span>}
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <BarraCobertura cob={(cobertura ?? []).filter((c) => c.pregunta_id === q.id)} total={entIds.length} />
                    {puedeEditar ? (
                      <form action={editarPregunta} className="flex items-center gap-1">
                        <input type="hidden" name="ruta" value={ruta} />
                        <input type="hidden" name="id" value={q.id} />
                        <button name="accion" value="critica" type="submit" title="Marcar o desmarcar como crítica">
                          <Chip tono={q.critica ? "bad" : "muted"}>{q.critica ? "Crítica" : "Normal"}</Chip>
                        </button>
                        <button name="accion" value="subir" type="submit" className="px-1 text-muted hover:text-fg" aria-label="Subir">↑</button>
                        <button name="accion" value="bajar" type="submit" className="px-1 text-muted hover:text-fg" aria-label="Bajar">↓</button>
                        <button name="accion" value="eliminar" type="submit" className="px-1 text-bad" aria-label="Eliminar pregunta">×</button>
                      </form>
                    ) : q.critica && <Chip tono="bad">Crítica</Chip>}
                  </div>
                </div>
              ))}
            </div>
          </Seccion>
        );
      })}

    </>
  );
}
