import { Aviso } from "@/components/Aviso";
import { Modal } from "@/components/Modal";
import { BarraApilada, Chip, Seccion } from "@/components/ui";
import { ESTADOS_REQ, bloquesDe, diaCaracas, fechaCorta, hoyCaracas, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { supa } from "@/lib/supabase/server";
import { aceptarEntrega, agregarRequerimientos, cambiarEstadoReq, editarRequerimiento, rechazarEntrega } from "./actions";
import { SubirDocumento } from "./Subir";

function peso(b: number | null) {
  if (!b) return "";
  return b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.ceil(b / 1024)} KB`;
}

export default async function Documentos({ params, searchParams }: PageProps<"/p/[codigo]/documentos">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "socio_admin" || rol === "pm";
  const BLOQUES = bloquesDe(p);
  const ruta = `/p/${p.codigo}/documentos`;
  const s = await supa();
  const [{ data: reqs }, { data: docs }, { data: entregas }, { data: perfiles }, { data: eventos }] = await Promise.all([
    s.schema("evidencia").from("requerimiento").select("id, bloque, orden, descripcion, estado, notas, fecha_solicitud, fecha_esperada, comentario_cliente, respuesta_ucab, propuesta_estado, visible_portal, fecha_fisica").eq("proyecto_id", p.id).order("bloque").order("orden"),
    s.schema("evidencia").from("documento").select("id, categoria, tipo, requerimiento_id, titulo, nombre_archivo, tamano, creado_en").eq("proyecto_id", p.id).order("creado_en", { ascending: false }),
    s.schema("portal").from("entrega").select("id, requerimiento_id, nombre_archivo, tamano, comentario, estado, creado_en, subido_por").eq("proyecto_id", p.id).order("creado_en", { ascending: false }),
    s.schema("core").from("perfil").select("id, nombre"),
    esPm ? s.schema("auditoria").from("evento").select("id, en, actor, accion, detalle").eq("proyecto_id", p.id).like("accion", "portal_%").order("en", { ascending: false }).limit(10) : Promise.resolve({ data: [] as { id: number; en: string; actor: string | null; accion: string; detalle: Record<string, unknown> }[] }),
  ]);
  const hoy = hoyCaracas();
  const porRevisar = (entregas ?? []).filter((e) => e.estado === "recibida");
  const nombreDe = new Map((perfiles ?? []).map((x) => [x.id, x.nombre]));
  const reqDe = new Map((reqs ?? []).map((r) => [r.id, r]));
  const ACC: Record<string, string> = { portal_visita: "entró al portal", portal_entrega: "entregó un archivo", portal_retiro: "retiró un archivo", portal_respuesta: "respondió una solicitud", portal_bloques: "asignó bloques a un colaborador" };
  const R = reqs ?? [];
  const D = docs ?? [];
  const orden = ["recibido", "parcial", "fisico", "no_existe", "solicitado"];
  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">Documentos</h2>
        <div className="flex flex-wrap gap-2">
          <Modal boton="Subir documentos" titulo="Subir documentos" ancho="lg">
            <SubirDocumento proyectoId={p.id} ruta={ruta} requerimientos={R.map((r) => ({ id: r.id, bloque: r.bloque, descripcion: r.descripcion }))} />
          </Modal>
          {esPm && (
            <Modal boton="Agregar requerimientos" titulo="Agregar requerimientos al checklist" principal={false}>
            <form action={agregarRequerimientos} className="flex flex-col gap-3 text-sm">
              <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={p.id} />
              <label className="flex flex-col gap-1 text-xs text-muted">Bloque
                <select name="bloque" className="input" required>{Object.entries(BLOQUES).map(([b, nombre]) => <option key={b} value={b}>{b} · {nombre}</option>)}</select>
              </label>
              <label className="flex flex-col gap-1 text-xs text-muted">Requerimientos, uno por línea
                <textarea name="descripciones" rows={8} required className="input text-sm" />
              </label>
              <button className="btn self-start" type="submit">Agregar</button>
            </form>
            </Modal>
          )}
        </div>
      </div>
      {porRevisar.length > 0 && (
        <Seccion titulo={`Entregas del cliente por revisar (${porRevisar.length})`}>
          <div className="card divide-y divide-line">
            {porRevisar.map((e) => {
              const r = e.requerimiento_id ? reqDe.get(e.requerimiento_id) : null;
              return (
                <div key={e.id} className="grid gap-3 p-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                  <div className="flex min-w-0 flex-col gap-1 text-sm">
                    <span className="font-medium">{e.nombre_archivo} <span className="text-xs text-muted">· {peso(e.tamano)}</span></span>
                    <span className="text-xs text-muted">{r ? `${r.bloque} · ${r.descripcion}` : "Sin solicitud"} · {nombreDe.get(e.subido_por ?? "") ?? "Cliente"} · {fechaCorta(diaCaracas(e.creado_en))}</span>
                    {e.comentario && <span className="text-xs">Comentario: {e.comentario}</span>}
                    <a className="text-xs font-semibold text-accent" href={`${ruta}/entrega/${e.id}`}>Revisar archivo (descarga de cuarentena)</a>
                  </div>
                  <div className="flex flex-col gap-2">
                    <form action={aceptarEntrega} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={e.id} />
                      <select name="estado_req" defaultValue="recibido" className="input w-auto py-1 text-xs" aria-label="Estado de la solicitud"><option value="recibido">Solicitud recibida</option><option value="parcial">Recibida parcial</option></select>
                      <input name="respuesta" className="input min-w-40 flex-1 py-1 text-xs" placeholder="Recibido conforme" aria-label="Respuesta al cliente" />
                      <button className="btn py-1 text-xs" type="submit">Aceptar</button>
                    </form>
                    <form action={rechazarEntrega} className="flex flex-wrap items-center gap-2">
                      <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="id" value={e.id} />
                      <input name="motivo" required minLength={5} className="input min-w-40 flex-1 py-1 text-xs" placeholder="Motivo (lo verá el cliente): falta el anexo…" aria-label="Motivo del rechazo" />
                      <button className="btn-ghost py-1 text-xs text-bad" type="submit">Rechazar</button>
                    </form>
                  </div>
                </div>
              );
            })}
          </div>
          <p className="text-xs text-muted">Lo que el cliente sube queda en cuarentena: no es evidencia hasta que se acepta. Al aceptar, el archivo pasa a los documentos del proyecto.</p>
        </Seccion>
      )}

      <Seccion titulo={`Documentos del proyecto (${D.filter((d) => d.categoria === "proyecto").length})`}>
        <div className="card overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-2">Documento</th><th className="px-4 py-2">Tipo</th><th className="px-4 py-2 text-right">Tamaño</th><th className="px-4 py-2">Cargado</th><th className="px-4 py-2" /></tr></thead>
            <tbody>
              {D.filter((d) => d.categoria === "proyecto").length === 0 && <tr><td colSpan={5} className="px-4 py-5 text-muted">Aquí van propuestas, metodología, calendarios e instrumentos del proyecto.</td></tr>}
              {D.filter((d) => d.categoria === "proyecto").map((d) => (
                <tr key={d.id} className="border-b border-line last:border-0">
                  <td className="px-4 py-2"><span className="font-medium">{d.titulo}</span><span className="block text-xs text-muted">{d.nombre_archivo}</span></td>
                  <td className="px-4 py-2"><Chip tono="acc">{d.tipo ?? "otro"}</Chip></td>
                  <td className="px-4 py-2 text-right tabular text-muted">{peso(d.tamano)}</td>
                  <td className="px-4 py-2 tabular text-muted">{new Date(d.creado_en).toLocaleDateString("es-VE")}</td>
                  <td className="px-4 py-2 text-right"><a className="text-accent" href={`${ruta}/descargar/${d.id}`}>Descargar</a></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Seccion>

      <Seccion titulo="Checklist documental del cliente">
        <div className="grid gap-4 lg:grid-cols-2">
          {Object.entries(BLOQUES).map(([b, nombre]) => {
            const del = R.filter((r) => r.bloque === b);
            if (!del.length && !esPm) return null;
            return (
              <div key={b} className="card flex flex-col gap-3 p-4">
                {del.length === 0 && <span className="text-sm font-medium">{b} · {nombre}</span>}
                {del.length > 0 && <BarraApilada etiqueta={`${b} · ${nombre}`} total={del.length} partes={orden.map((e) => ({ nombre: ESTADOS_REQ[e].label, color: ESTADOS_REQ[e].color, valor: del.filter((r) => r.estado === e).length }))} />}
                <ul className="flex flex-col divide-y divide-line text-sm">
                  {del.map((r) => {
                    const archivos = D.filter((d) => d.requerimiento_id === r.id);
                    const vencida = r.estado === "solicitado" && r.fecha_esperada && r.fecha_esperada < hoy;
                    return (
                      <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 py-2">
                        <div className="min-w-0 flex-1">
                          {esPm ? (
                            <details>
                              <summary className="cursor-pointer">{r.descripcion}</summary>
                              <form action={editarRequerimiento} className="mt-2 flex flex-col gap-2">
                                <input type="hidden" name="id" value={r.id} /><input type="hidden" name="ruta" value={ruta} />
                                <input name="descripcion" defaultValue={r.descripcion} className="input" aria-label="Descripción" />
                                <input name="notas" defaultValue={r.notas ?? ""} className="input" placeholder="Notas internas (opcional)" aria-label="Notas" />
                                <label className="flex items-center gap-2 text-xs text-muted">Fecha esperada <input type="date" name="fecha_esperada" defaultValue={r.fecha_esperada ?? ""} className="input w-auto py-1" /></label>
                                <input name="respuesta_ucab" defaultValue={r.respuesta_ucab ?? ""} className="input" placeholder="Respuesta visible para el cliente" aria-label="Respuesta al cliente" />
                                <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="visible_portal" defaultChecked={r.visible_portal} /> Visible en el portal del cliente</label>
                                {r.propuesta_estado && <label className="flex items-center gap-2 text-xs"><input type="checkbox" name="limpiar_propuesta" /> Descartar la propuesta del colaborador</label>}
                                <div className="flex gap-2">
                                  <button className="btn-ghost px-2 py-1 text-xs" type="submit">Guardar</button>
                                  <button className="px-2 py-1 text-xs text-bad" type="submit" name="accion" value="eliminar">Eliminar</button>
                                </div>
                              </form>
                            </details>
                          ) : <span>{r.descripcion}</span>}
                          {r.notas && <span className="block text-xs text-muted">{r.notas}</span>}
                          <span className="flex flex-wrap gap-x-3 text-xs text-muted">
                            {r.fecha_esperada && <span className={vencida ? "text-bad" : ""}>Esperado {fechaCorta(r.fecha_esperada)}{vencida ? " · vencido" : ""}</span>}
                            {!r.visible_portal && <span>Oculto en el portal</span>}
                            {(entregas ?? []).filter((e) => e.requerimiento_id === r.id && e.estado === "recibida").length > 0 && <span className="text-info">Entrega del cliente por revisar</span>}
                          </span>
                          {r.comentario_cliente && <span className="block text-xs">Cliente: {r.comentario_cliente}</span>}
                          {r.propuesta_estado && <span className="block text-xs text-warn">Propuesta de un colaborador: {ESTADOS_REQ[r.propuesta_estado]?.label} (la enlace debe confirmar)</span>}
                          {archivos.map((a) => <a key={a.id} href={`${ruta}/descargar/${a.id}`} className="block truncate text-xs text-accent">{a.nombre_archivo}</a>)}
                        </div>
                        <form key={`${r.id}-${r.estado}`} action={cambiarEstadoReq} className="flex items-center gap-2">
                          <input type="hidden" name="id" value={r.id} /><input type="hidden" name="ruta" value={ruta} />
                          <select name="estado" defaultValue={r.estado} className="input w-36 py-1 text-xs" aria-label={`Estado de ${r.descripcion}`}>
                            {orden.map((e) => <option key={e} value={e}>{ESTADOS_REQ[e].label}</option>)}
                          </select>
                          <button className="btn-ghost px-2 py-1 text-xs" type="submit">Guardar</button>
                        </form>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>
        <p className="text-xs text-muted">«No existe» también es dato para el diagnóstico: regístralo cuando el cliente confirme que no lo tiene. La enlace también puede marcarlo desde el portal.</p>
      </Seccion>

      {esPm && (eventos ?? []).length > 0 && (
        <Seccion titulo="Actividad del cliente en el portal">
          <div className="card flex flex-col gap-1.5 p-4 text-sm">
            {(eventos ?? []).map((ev) => (
              <div key={ev.id} className="grid grid-cols-[72px_minmax(0,1fr)] gap-2">
                <span className="font-mono text-xs text-muted">{fechaCorta(diaCaracas(ev.en))}</span>
                <span className="min-w-0 truncate"><b className="font-semibold">{nombreDe.get(ev.actor ?? "") ?? "Cliente"}</b> {ACC[ev.accion] ?? ev.accion}{typeof ev.detalle?.archivo === "string" ? ` · ${ev.detalle.archivo}` : ""}</span>
              </div>
            ))}
          </div>
        </Seccion>
      )}
    </>
  );
}
