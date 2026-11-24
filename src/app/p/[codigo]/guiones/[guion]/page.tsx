import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { DIMENSIONES, NIVELES, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { agregarPreguntas, cambiarEstadoGuion, crearSeccion, editarPregunta, eliminarSeccion } from "../actions";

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
  const { data: g } = await s.schema("evidencia").from("guion").select("id, codigo, nombre, nivel, version, estado, objetivo").eq("id", guionId).eq("proyecto_id", p.id).maybeSingle();
  if (!g) notFound();
  const [{ data: secciones }, { data: preguntas }, { data: ents }] = await Promise.all([
    s.schema("evidencia").from("guion_seccion").select("id, orden, titulo, dimension").eq("guion_id", g.id).order("orden"),
    s.schema("evidencia").from("pregunta").select("id, seccion_id, orden, texto, critica, dimension").eq("proyecto_id", p.id).order("orden"),
    s.schema("evidencia").from("entrevista").select("id, codigo, estado").eq("guion_id", g.id),
  ]);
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
      </div>
      <Aviso ok={sp.ok} error={sp.error} />

      {(secciones ?? []).map((sec) => {
        const qs = Q.filter((q) => q.seccion_id === sec.id);
        return (
          <Seccion key={sec.id} titulo={`${sec.orden}. ${sec.titulo}`}
            accion={<div className="flex items-center gap-2">{sec.dimension && <Chip tono="acc">{etiquetaDimension(sec.dimension)}</Chip>}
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
              {puedeEditar && (
                <form action={agregarPreguntas} className="flex flex-col gap-2 p-4">
                  <input type="hidden" name="ruta" value={ruta} />
                  <input type="hidden" name="seccion_id" value={sec.id} />
                  <input type="hidden" name="proyecto_id" value={p.id} />
                  <textarea name="preguntas" rows={qs.length ? 2 : 4} className="input text-sm" aria-label={`Agregar preguntas a ${sec.titulo}`}
                    placeholder={"Pega una o varias preguntas, una por línea.\n* Empieza con asterisco las críticas."} />
                  <button className="btn-ghost self-start" type="submit">Agregar preguntas</button>
                </form>
              )}
            </div>
          </Seccion>
        );
      })}

      {puedeEditar && (
        <Seccion titulo="Nuevo bloque">
          <form action={crearSeccion} className="card grid gap-3 p-4 sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_auto]">
            <input type="hidden" name="ruta" value={ruta} />
            <input type="hidden" name="guion_id" value={g.id} />
            <input type="hidden" name="proyecto_id" value={p.id} />
            <input name="titulo" required className="input" placeholder="p. ej. Estructura y capacidad" aria-label="Título del bloque" />
            <select name="dimension" className="input" defaultValue="" aria-label="Dimensión">
              <option value="">Sin dimensión</option>
              {Object.entries(DIMENSIONES).filter(([k]) => (p.config.dimensiones ?? []).includes(k) || !p.config.dimensiones).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select>
            <button className="btn" type="submit">Agregar bloque</button>
          </form>
          <p className="text-xs text-muted">Cada bloque es también la unidad del semáforo de tono en la minuta.</p>
        </Seccion>
      )}
    </>
  );
}
