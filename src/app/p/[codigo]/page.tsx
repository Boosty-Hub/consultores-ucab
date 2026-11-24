import Link from "next/link";
import { BarraApilada, Chip, Kpi, Seccion } from "@/components/ui";
import { ESTADOS_ENTREVISTA, bloquesDe, ESTADOS_HITO, ESTADOS_REQ, TIPOS_HITO, diasHasta, dimensionesDe, etiquetaDimension, fechaCorta, hoyCaracas, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { supa } from "@/lib/supabase/server";

export default async function Tablero({ params }: PageProps<"/p/[codigo]">) {
  const { codigo } = await params;
  const p = await proyectoPorCodigo(codigo);
  const s = await supa();
  const [{ data: ents }, { data: reqs }, { data: docs }] = await Promise.all([
    s.schema("evidencia").from("entrevista").select("id, codigo, serie, area, nivel, fecha, estado").eq("proyecto_id", p.id).order("numero"),
    s.schema("evidencia").from("requerimiento").select("bloque, estado").eq("proyecto_id", p.id),
    s.schema("evidencia").from("documento").select("id, categoria").eq("proyecto_id", p.id),
  ]);
  const E = (ents ?? []).filter((e) => e.serie === "E" && e.estado !== "cancelada");
  const conMinuta = E.filter((e) => ["revisada", "cerrada"].includes(e.estado)).length;
  const realizadas = E.filter((e) => !["por_agendar", "agendada"].includes(e.estado)).length;
  const R = reqs ?? [];
  const resueltos = R.filter((r) => r.estado !== "solicitado").length;
  // F1 · calendario, hallazgos y preguntas guía
  const hoy = hoyCaracas();
  const rol = await rolEnProyecto(p.id);
  const veEvidencia = rol !== "coordinacion";
  const [{ data: semana }, { data: fase }, { data: hitos }, { data: hall }, { data: pgs }, { data: vinc }] = await Promise.all([
    s.schema("core").from("semana").select("numero, tipo, inicio, fin").eq("proyecto_id", p.id).lte("inicio", hoy).gte("fin", hoy).maybeSingle(),
    s.schema("core").from("fase").select("orden, nombre").eq("proyecto_id", p.id).lte("inicio", hoy).gte("fin", hoy).maybeSingle(),
    s.schema("core").from("hito").select("id, tipo, titulo, fecha, estado").eq("proyecto_id", p.id).gte("fecha", hoy).neq("estado", "cancelado").order("fecha").limit(6),
    s.schema("evidencia").from("hallazgo").select("id, dimension, estado").eq("proyecto_id", p.id).in("estado", ["propuesto", "validado"]),
    s.schema("entregables").from("pregunta_guia").select("id").eq("proyecto_id", p.id).eq("estado", "activa"),
    s.schema("evidencia").from("hallazgo_pregunta").select("pregunta_guia_id, hallazgo_id").eq("proyecto_id", p.id),
  ]);
  const entrega = (hitos ?? []).find((h) => h.tipo === "entrega") ?? null;
  const diasEntrega = entrega ? diasHasta(entrega.fecha) : diasHasta(p.config.entregable_1);
  const Hv = hall ?? [];
  const validadoDe = new Map(Hv.map((h) => [h.id, h.estado === "validado"]));
  const pgEstado = (pgs ?? []).map((q) => {
    const hs = (vinc ?? []).filter((v) => v.pregunta_guia_id === q.id && validadoDe.has(v.hallazgo_id));
    const val = hs.filter((v) => validadoDe.get(v.hallazgo_id)).length;
    return val >= 2 ? "sostenida" : hs.length ? "debil" : "sin";
  });
  const porEstado = Object.entries(ESTADOS_ENTREVISTA)
    .map(([k, v]) => ({ k, ...v, n: E.filter((e) => e.estado === k).length }))
    .filter((x) => x.n > 0);

  return (
    <>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {semana && <Chip tono="acc">{semana.tipo === "pausa" ? "Semana de pausa" : `Semana ${semana.numero}`} · {fechaCorta(semana.inicio)} – {fechaCorta(semana.fin)}</Chip>}
        {fase && <Chip>{fase.nombre}</Chip>}
        <Link href={`/p/${p.codigo}/calendario`} className="text-accent">Calendario y sesión semanal</Link>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi valor={`${realizadas}/${E.length}`} etiqueta="entrevistas realizadas" nota={`${conMinuta} con minuta revisada`} />
        <Kpi valor={R.length ? `${Math.round((resueltos / R.length) * 100)} %` : "—"} etiqueta="requerimientos documentales resueltos" nota={`${resueltos} de ${R.length}`} />
        <Kpi valor={(docs ?? []).length} etiqueta="documentos cargados" nota={`${(docs ?? []).filter((d) => d.categoria === "proyecto").length} del proyecto · ${(docs ?? []).filter((d) => d.categoria === "cliente").length} del cliente`} />
        <Kpi valor={diasEntrega ?? "—"} etiqueta={entrega ? `días a ${entrega.titulo}` : "días a la próxima entrega"} nota={entrega ? `entrega ${fechaCorta(entrega.fecha)}` : "Sin entregas en el calendario"} />
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {veEvidencia && (
          <Seccion titulo="Hallazgos por dimensión" accion={<Link className="text-sm text-accent" href={`/p/${p.codigo}/hallazgos`}>Banco</Link>}>
            <div className="card flex flex-col gap-3 p-4">
              {!Hv.length ? <p className="text-sm text-muted">El banco está vacío. Los hallazgos salen de las minutas revisadas o se cargan a mano.</p> : (
                <>
                  {dimensionesDe(p).map((d) => {
                    const del = Hv.filter((h) => h.dimension === d);
                    return (
                      <BarraApilada key={d} etiqueta={etiquetaDimension(d, p)} total={Math.max(...dimensionesDe(p).map((x) => Hv.filter((h) => h.dimension === x).length))}
                        partes={[{ nombre: "Validados", color: "var(--ok)", valor: del.filter((h) => h.estado === "validado").length }, { nombre: "Propuestos", color: "var(--info)", valor: del.filter((h) => h.estado === "propuesto").length }]} />
                    );
                  })}
                  <div className="flex gap-3 text-xs text-muted">
                    <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "var(--ok)" }} />Validados</span>
                    <span className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "var(--info)" }} />Propuestos</span>
                  </div>
                </>
              )}
            </div>
          </Seccion>
        )}
        <Seccion titulo="Preguntas guía" accion={<Link className="text-sm text-accent" href={`/p/${p.codigo}/preguntas`}>Matriz</Link>}>
          <div className="card flex flex-col gap-3 p-4">
            {!pgEstado.length ? <p className="text-sm text-muted">Aún no hay preguntas guía cargadas.</p> : (
              <>
                <div className="flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label="Respaldo de las preguntas guía">
                  {([["sostenida", "var(--ok)"], ["debil", "var(--warn)"], ["sin", "var(--bad)"]] as const).map(([k, c]) => {
                    const n = pgEstado.filter((x) => x === k).length;
                    return n ? <span key={k} style={{ width: `${(n / pgEstado.length) * 100}%`, background: c }} /> : null;
                  })}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Chip tono="ok">Sostenidas · {pgEstado.filter((x) => x === "sostenida").length}</Chip>
                  <Chip tono="warn">Débiles · {pgEstado.filter((x) => x === "debil").length}</Chip>
                  <Chip tono="bad">Sin evidencia · {pgEstado.filter((x) => x === "sin").length}</Chip>
                </div>
                {!veEvidencia && <p className="text-xs text-muted">El detalle de hallazgos no está disponible para coordinación.</p>}
              </>
            )}
          </div>
        </Seccion>
        <Seccion titulo="Próximos hitos" accion={<Link className="text-sm text-accent" href={`/p/${p.codigo}/calendario`}>Calendario</Link>}>
          <div className="card divide-y divide-line">
            {(hitos ?? []).map((h) => (
              <div key={h.id} className="flex items-center justify-between gap-3 px-4 py-2.5 text-sm">
                <span className="min-w-0"><span className="font-mono text-xs text-muted tabular">{fechaCorta(h.fecha)}</span> <span className={h.tipo === "entrega" ? "font-semibold" : ""}>{h.titulo}</span></span>
                <Chip tono={h.tipo === "entrega" ? "bad" : ESTADOS_HITO[h.estado]?.tono}>{TIPOS_HITO[h.tipo]}</Chip>
              </div>
            ))}
            {!hitos?.length && <p className="p-4 text-sm text-muted">Sin hitos próximos.</p>}
          </div>
        </Seccion>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Seccion titulo="Cobertura documental por bloque" accion={<Link className="text-sm text-accent" href={`/p/${p.codigo}/documentos`}>Ver checklist</Link>}>
          <div className="card flex flex-col gap-3 p-4">
            {Object.entries(bloquesDe(p)).map(([b, nombre]) => {
              const del = R.filter((r) => r.bloque === b);
              if (!del.length) return null;
              const orden = ["recibido", "parcial", "fisico", "no_existe", "solicitado"];
              return (
                <BarraApilada
                  key={b}
                  etiqueta={`${b} · ${nombre}`}
                  total={del.length}
                  partes={orden.map((e) => ({ nombre: ESTADOS_REQ[e].label, color: ESTADOS_REQ[e].color, valor: del.filter((r) => r.estado === e).length }))}
                />
              );
            })}
            <div className="flex flex-wrap gap-3 pt-1 text-xs text-muted">
              {["recibido", "parcial", "fisico", "no_existe"].map((e) => (
                <span key={e} className="flex items-center gap-1.5"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: ESTADOS_REQ[e].color }} />{ESTADOS_REQ[e].label}</span>
              ))}
            </div>
          </div>
        </Seccion>

        <Seccion titulo="Entrevistas" accion={<Link className="text-sm text-accent" href={`/p/${p.codigo}/entrevistas`}>Plan de entrevistas</Link>}>
          <div className="card flex flex-col gap-3 p-4">
            {E.length === 0 ? (
              <p className="text-sm text-muted">Aún no hay entrevistas en el plan. Créalas en la pestaña Entrevistas.</p>
            ) : (
              <>
                <div className="flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label="Entrevistas por estado">
                  {porEstado.map((x) => (
                    <span key={x.k} title={`${x.label}: ${x.n}`} style={{ width: `${(x.n / E.length) * 100}%`, background: `var(--${x.tono === "muted" ? "line" : x.tono})` }} />
                  ))}
                </div>
                <div className="flex flex-wrap gap-2">
                  {porEstado.map((x) => <Chip key={x.k} tono={x.tono}>{x.label} · {x.n}</Chip>)}
                </div>
                <ul className="divide-y divide-line text-sm">
                  {E.slice(0, 8).map((e) => (
                    <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                      <Link href={`/p/${p.codigo}/entrevistas/${e.codigo}`} className="flex min-w-0 items-baseline gap-2">
                        <span className="font-mono text-xs text-accent">{e.codigo}</span>
                        <span className="truncate">{e.area ?? "Área por definir"}</span>
                      </Link>
                      <Chip tono={ESTADOS_ENTREVISTA[e.estado]?.tono}>{ESTADOS_ENTREVISTA[e.estado]?.label}</Chip>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </Seccion>
      </div>
    </>
  );
}
