import { notFound, redirect } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { requerirCliente } from "@/lib/sesion";
import { BLOQUES, fechaCorta, hoyCaracas } from "@/lib/datos";
import { ESTADOS_ENTREGA, ESTADOS_SOLICITUD } from "@/lib/portal";
import { asignarBloques, responderSolicitud, retirarEntrega } from "../actions";
import { SubirEntrega } from "./SubirEntrega";

type Entrega = { id: string; nombre: string; estado: string; motivo: string | null; creado_en: string; mia: boolean; tamano: number | null };
type Sol = {
  id: string; bloque: string; orden: number; descripcion: string; estado: string; fecha_solicitud: string | null; fecha_esperada: string | null;
  comentario_cliente: string | null; respuesta_ucab: string | null; fecha_fisica: string | null; propuesta_estado: string | null; puede_entregar: boolean; entregas: Entrega[];
};

export default async function SolicitudesPortal({ params, searchParams }: PageProps<"/portal/[codigo]/solicitudes">) {
  await requerirCliente();
  const { codigo } = await params;
  const sp = await searchParams;
  const s = await supa();
  const { data: mios } = await s.schema("portal").rpc("mis_proyectos");
  const p = ((mios ?? []) as { proyecto_id: string; codigo: string; roles: string[] }[]).find((x) => x.codigo === codigo.toUpperCase());
  if (!p) notFound();
  if (!p.roles.some((r) => r === "enlace" || r === "colaborador")) redirect(`/portal/${p.codigo}`);
  const esEnlace = p.roles.includes("enlace");
  const [{ data }, { data: ini }, { data: colab }] = await Promise.all([
    s.schema("portal").rpc("mis_solicitudes", { p_proyecto: p.proyecto_id }),
    s.schema("portal").rpc("inicio", { p_proyecto: p.proyecto_id }),
    esEnlace ? s.schema("portal").rpc("colaboradores", { p_proyecto: p.proyecto_id }) : Promise.resolve({ data: [] }),
  ]);
  const S = (data ?? []) as Sol[];
  const nombres = { ...BLOQUES, ...((ini as { bloques_nombre?: Record<string, string> })?.bloques_nombre ?? {}) };
  const hoy = hoyCaracas();
  const ruta = `/portal/${p.codigo}/solicitudes`;
  const resueltas = S.filter((x) => x.estado !== "solicitado").length;
  const enRevision = S.filter((x) => x.entregas.some((e) => e.estado === "recibida")).length;
  const bloques = [...new Set(S.map((x) => x.bloque))].sort();

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <section className="flex flex-col gap-3">
        <h1 className="font-display text-xl font-semibold">Documentos solicitados</h1>
        <div className="flex flex-col gap-1.5">
          <div className="flex h-3 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={`${resueltas} de ${S.length} resueltos`}>
            <span style={{ width: `${S.length ? (resueltas / S.length) * 100 : 0}%`, background: "var(--ok)" }} />
            <span style={{ width: `${S.length ? (enRevision / S.length) * 100 : 0}%`, background: "var(--info)" }} />
          </div>
          <p className="text-sm text-muted"><b className="text-fg">{resueltas} de {S.length}</b> resueltos · {enRevision} en revisión por UCAB · {S.length - resueltas - enRevision} pendientes</p>
        </div>
        <p className="rounded-lg bg-surface-2 p-3 text-xs text-muted">Entrega en digital cuando sea posible, sin marcas de agua, sin identificadores institucionales innecesarios y sin datos personales. Si un documento no existe, márcalo: la ausencia también es información para el diagnóstico.</p>
      </section>

      {bloques.map((b) => {
        const del = S.filter((x) => x.bloque === b);
        const pend = del.filter((x) => x.estado === "solicitado").length;
        return (
          <details key={b} className="card" open={pend > 0}>
            <summary className="flex cursor-pointer items-center justify-between gap-3 px-4 py-3">
              <span className="font-display font-semibold">{b} · {nombres[b]}</span>
              <span className="font-mono text-xs text-muted tabular">{del.length - pend}/{del.length}</span>
            </summary>
            <div className="divide-y divide-line border-t border-line">
              {del.map((x) => {
                const vencida = x.estado === "solicitado" && x.fecha_esperada && x.fecha_esperada < hoy;
                const enRev = x.entregas.some((e) => e.estado === "recibida");
                return (
                  <div key={x.id} id={`r-${x.id}`} className="flex flex-col gap-2.5 px-4 py-3">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <span className="min-w-0 flex-1 font-medium">{x.descripcion}</span>
                      <span className="flex flex-wrap gap-1.5">
                        {enRev && x.estado === "solicitado" ? <Chip tono="info">En revisión</Chip> : <Chip tono={ESTADOS_SOLICITUD[x.estado]?.tono}>{ESTADOS_SOLICITUD[x.estado]?.label}</Chip>}
                        {vencida && !enRev && <Chip tono="bad">Vencida</Chip>}
                      </span>
                    </div>
                    <span className="text-xs text-muted">
                      {x.fecha_solicitud && `Solicitado ${fechaCorta(x.fecha_solicitud)}`}{x.fecha_esperada && ` · esperado ${fechaCorta(x.fecha_esperada)}`}{x.estado === "fisico" && x.fecha_fisica && ` · entregado en físico el ${fechaCorta(x.fecha_fisica)}`}
                    </span>
                    {x.respuesta_ucab && <p className="rounded-md bg-accent-soft px-3 py-2 text-sm"><b className="text-accent">UCAB:</b> {x.respuesta_ucab}</p>}
                    {x.comentario_cliente && <p className="text-sm text-muted">Tu comentario: {x.comentario_cliente}</p>}
                    {x.propuesta_estado && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-warn-soft px-3 py-2 text-sm text-warn">
                        <span>Propuesto por un colaborador: {ESTADOS_SOLICITUD[x.propuesta_estado]?.label}</span>
                        {esEnlace && (
                          <form action={responderSolicitud}>
                            <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={x.id} /><input type="hidden" name="estado" value={x.propuesta_estado} /><input type="hidden" name="comentario" value={x.comentario_cliente ?? "Confirmado por la enlace"} />
                            <button className="btn py-1 text-xs" type="submit">Confirmar</button>
                          </form>
                        )}
                      </div>
                    )}
                    {x.entregas.length > 0 && (
                      <ul className="flex flex-col gap-1.5">
                        {x.entregas.map((e) => (
                          <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md bg-surface-2 px-3 py-2 text-sm">
                            <span className="min-w-0 truncate">{e.nombre} <span className="text-xs text-muted">· {fechaCorta(e.creado_en.slice(0, 10))}</span></span>
                            <span className="flex items-center gap-2">
                              <Chip tono={ESTADOS_ENTREGA[e.estado]?.tono}>{ESTADOS_ENTREGA[e.estado]?.label}</Chip>
                              {e.mia && e.estado === "recibida" && (
                                <form action={retirarEntrega}><input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={e.id} /><button className="text-xs text-bad" type="submit">Retirar</button></form>
                              )}
                            </span>
                            {e.estado === "rechazada" && e.motivo && <span className="w-full text-xs text-bad">Motivo: {e.motivo}</span>}
                          </li>
                        ))}
                      </ul>
                    )}
                    {x.puede_entregar && ["solicitado", "parcial"].includes(x.estado) && (
                      <>
                        <SubirEntrega proyectoId={p.proyecto_id} requerimientoId={x.id} ruta={ruta} />
                        <details className="text-sm">
                          <summary className="cursor-pointer text-xs font-semibold text-accent">No existe · entrega física · comentario</summary>
                          <div className="mt-2 grid gap-2 sm:grid-cols-3">
                            <form action={responderSolicitud} className="flex flex-col gap-1.5">
                              <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={x.id} /><input type="hidden" name="estado" value="no_existe" />
                              <input name="comentario" required minLength={3} className="input" placeholder="¿Por qué no existe?" aria-label="Motivo" />
                              <button className="btn-ghost justify-center text-xs" type="submit">{esEnlace ? "Marcar «no existe»" : "Proponer «no existe»"}</button>
                            </form>
                            <form action={responderSolicitud} className="flex flex-col gap-1.5">
                              <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={x.id} /><input type="hidden" name="estado" value="fisico" />
                              <input type="date" name="fecha" defaultValue={hoy} className="input" aria-label="Fecha de entrega física" />
                              <button className="btn-ghost justify-center text-xs" type="submit">{esEnlace ? "Entregado en físico" : "Proponer entrega física"}</button>
                            </form>
                            <form action={responderSolicitud} className="flex flex-col gap-1.5">
                              <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={x.id} /><input type="hidden" name="estado" value="comentario" />
                              <input name="comentario" defaultValue={x.comentario_cliente ?? ""} className="input" placeholder="Comentario para UCAB" aria-label="Comentario" />
                              <button className="btn-ghost justify-center text-xs" type="submit">Guardar comentario</button>
                            </form>
                          </div>
                        </details>
                      </>
                    )}
                    {esEnlace && ["no_existe", "fisico"].includes(x.estado) && (
                      <form action={responderSolicitud}>
                        <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={x.id} /><input type="hidden" name="estado" value="solicitado" /><input type="hidden" name="comentario" value="" />
                        <button className="text-xs text-accent" type="submit">Volver a pendiente</button>
                      </form>
                    )}
                  </div>
                );
              })}
            </div>
          </details>
        );
      })}
      {!S.length && <div className="card p-5 text-sm text-muted">No hay solicitudes abiertas.</div>}

      {esEnlace && (colab ?? []).length > 0 && (
        <section className="flex flex-col gap-2">
          <h2 className="font-mono text-xs uppercase tracking-wide text-muted">Tu equipo · bloques que puede entregar</h2>
          <div className="card divide-y divide-line">
            {((colab ?? []) as { usuario_cliente_id: string; nombre: string; cargo: string | null; bloques: string[] }[]).map((c) => (
              <form key={c.usuario_cliente_id} action={asignarBloques} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
                <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={p.proyecto_id} /><input type="hidden" name="usuario_cliente_id" value={c.usuario_cliente_id} />
                <span className="min-w-0 text-sm">{c.nombre}<span className="block text-xs text-muted">{c.cargo}</span></span>
                <span className="flex flex-wrap items-center gap-2">
                  {Object.keys(BLOQUES).map((b) => <label key={b} className="flex items-center gap-1 text-sm"><input type="checkbox" name="bloques" value={b} defaultChecked={c.bloques.includes(b)} />{b}</label>)}
                  <button className="btn-ghost py-1 text-xs" type="submit">Guardar</button>
                </span>
              </form>
            ))}
          </div>
        </section>
      )}
    </>
  );
}
