import { Aviso } from "@/components/Aviso";
import { Modal } from "@/components/Modal";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { ESTADOS_HITO, TIPOS_HITO, fechaCorta, hoyCaracas, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { actualizarFase, actualizarHito, agregarFase, crearHito, eliminarFase, eliminarHito, guardarSemana, regenerarSemanas } from "./actions";

type Fase = { id: string; orden: number; nombre: string; inicio: string; fin: string; nota: string | null };
type Semana = { id: string; fase_id: string | null; numero: number | null; tipo: string; inicio: string; fin: string; agenda: string | null; acuerdos: string | null };
type Hito = { id: string; tipo: string; titulo: string; fecha: string; publicable: boolean; estado: string; notas: string | null };

const COLOR_FASE = ["var(--accent)", "var(--info)", "var(--ok)", "var(--warn)"];

export default async function Calendario({ params, searchParams }: PageProps<"/p/[codigo]/calendario">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "socio_admin" || rol === "pm";
  const s = await supa();
  const [{ data: fases }, { data: semanas }, { data: hitos }] = await Promise.all([
    s.schema("core").from("fase").select("id, orden, nombre, inicio, fin, nota").eq("proyecto_id", p.id).order("orden"),
    s.schema("core").from("semana").select("id, fase_id, numero, tipo, inicio, fin, agenda, acuerdos").eq("proyecto_id", p.id).order("inicio"),
    s.schema("core").from("hito").select("id, tipo, titulo, fecha, publicable, estado, notas").eq("proyecto_id", p.id).order("fecha"),
  ]);
  const F = (fases ?? []) as Fase[];
  const S = (semanas ?? []) as Semana[];
  const H = (hitos ?? []) as Hito[];
  const ruta = `/p/${p.codigo}/calendario`;
  const hoy = hoyCaracas();

  const formFase = (
    <form action={agregarFase} className="flex flex-col gap-3 text-sm">
      <input type="hidden" name="ruta" value={ruta} />
      <input type="hidden" name="proyecto_id" value={p.id} />
      <label className="flex flex-col gap-1 text-xs text-muted">Nombre<input name="nombre" required className="input" placeholder={`Fase ${F.length + 1} · nombre`} /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="flex flex-col gap-1 text-xs text-muted">Inicio<input type="date" name="inicio" required defaultValue={F.length ? "" : p.inicio ?? ""} className="input" /></label>
        <label className="flex flex-col gap-1 text-xs text-muted">Fin<input type="date" name="fin" required defaultValue={F.length ? "" : p.fin ?? ""} className="input" /></label>
      </div>
      <button className="btn self-start" type="submit">Agregar fase</button>
    </form>
  );
  const modalFase = <Modal boton="Agregar fase" titulo="Agregar fase" ancho="sm" principal={!F.length}>{formFase}</Modal>;

  if (!S.length) {
    return (
      <>
        <Aviso ok={sp.ok} error={sp.error} />
        <div className="card flex flex-col gap-4 p-6">
          <p className="text-sm text-muted">Este proyecto todavía no tiene calendario. {esPm ? "Crea la primera fase: las semanas numeradas se generan solas, descontando las pausas definidas en la ficha." : "La PM lo carga con sus fases."}</p>
          {esPm && <div>{modalFase}</div>}
        </div>
      </>
    );
  }

  const idxHoy = S.findIndex((w) => w.inicio <= hoy && hoy <= w.fin);
  const actual = idxHoy >= 0 ? S[idxHoy] : null;
  const totalTrabajo = S.filter((w) => w.tipo === "trabajo").length;
  const faseActual = F.find((f) => f.inicio <= hoy && hoy <= f.fin);
  const proxEntrega = H.find((h) => h.tipo === "entrega" && h.fecha >= hoy && h.estado !== "cancelado");
  const dias = proxEntrega ? Math.round((new Date(proxEntrega.fecha).getTime() - new Date(hoy).getTime()) / 86400000) : null;
  const semanasTrabajoRestantes = proxEntrega ? S.filter((w) => w.tipo === "trabajo" && w.inicio > hoy && w.inicio <= proxEntrega.fecha).length : null;
  const vencidos = H.filter((h) => h.estado === "previsto" && h.fecha < hoy);
  const colorFase = (id: string | null) => COLOR_FASE[Math.max(F.findIndex((f) => f.id === id), 0) % COLOR_FASE.length];
  // Sesión semanal: la actual o, en pausa / fuera de rango, la próxima de trabajo.
  const sesion = actual?.tipo === "trabajo" ? actual : S.find((w) => w.tipo === "trabajo" && w.inicio > hoy) ?? S[S.length - 1];
  const anteriores = S.filter((w) => w.tipo === "trabajo" && w.fin < (sesion?.inicio ?? hoy) && (w.agenda || w.acuerdos)).reverse();

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">Calendario</h2>
        {esPm && (
          <div className="flex flex-wrap gap-2">
            <Modal boton="Nuevo hito" titulo="Nuevo hito">
              <form action={crearHito} className="grid gap-3 sm:grid-cols-2">
                <input type="hidden" name="ruta" value={ruta} />
                <input type="hidden" name="proyecto_id" value={p.id} />
                <input name="titulo" required placeholder="Nuevo hito: p. ej. Comité de avance" className="input sm:col-span-2" aria-label="Título del hito" />
                <input type="date" name="fecha" required className="input" aria-label="Fecha" />
                <select name="tipo" className="input" defaultValue="reunion" aria-label="Tipo">
                  {Object.entries(TIPOS_HITO).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                </select>
                <input name="notas" placeholder="Nota (opcional)" className="input sm:col-span-2" aria-label="Nota" />
                <div className="flex items-center justify-between gap-3 sm:col-span-2">
                  <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="publicable" /> Visible al cliente</label>
                  <button className="btn" type="submit">Agregar</button>
                </div>
              </form>
            </Modal>
            {modalFase}
          </div>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi
          valor={actual ? (actual.tipo === "pausa" ? "Pausa" : `Semana ${actual.numero}`) : hoy < S[0].inicio ? "Por iniciar" : "Cerrado"}
          etiqueta={actual?.tipo === "trabajo" ? `de ${totalTrabajo} semanas de trabajo` : "Calendario del proyecto"}
          nota={actual ? `${fechaCorta(actual.inicio)} – ${fechaCorta(actual.fin)}` : undefined}
        />
        <Kpi valor={faseActual ? `Fase ${faseActual.orden}` : "—"} etiqueta={faseActual?.nombre.replace(/^Fase \d+ · /, "") ?? "Sin fase en curso"} />
        <Kpi
          valor={dias !== null ? `${dias} d` : "—"}
          etiqueta={proxEntrega ? `para ${proxEntrega.titulo}` : "Sin entregas próximas"}
          nota={semanasTrabajoRestantes !== null ? `${semanasTrabajoRestantes} semanas de trabajo efectivas (sin pausa)` : undefined}
        />
        <Kpi
          valor={`${H.filter((h) => h.estado === "cumplido").length}/${H.filter((h) => h.estado !== "cancelado").length}`}
          etiqueta="Hitos cumplidos"
          nota={vencidos.length ? `${vencidos.length} previsto(s) con fecha pasada` : undefined}
        />
      </div>

      <Seccion titulo="Línea de tiempo">
        <div className="card overflow-x-auto p-4">
          <div className="grid min-w-[760px] gap-y-1.5" style={{ gridTemplateColumns: `repeat(${S.length}, minmax(0, 1fr))` }}>
            {F.map((f) => {
              const a = S.findIndex((w) => w.fin >= f.inicio);
              const b = S.findLastIndex((w) => w.inicio <= f.fin);
              if (a < 0 || b < a) return null;
              return (
                <div key={f.id} className="truncate rounded-md px-2 py-1 text-xs font-semibold text-white"
                  style={{ gridColumn: `${a + 1} / ${b + 2}`, gridRow: 1, background: colorFase(f.id) }} title={`${f.nombre} · ${fechaCorta(f.inicio)} – ${fechaCorta(f.fin)}`}>
                  {f.nombre}
                </div>
              );
            })}
            {S.map((w, i) => {
              const esHoy = i === idxHoy;
              return (
                <div key={w.id} style={{ gridColumn: i + 1, gridRow: 2 }}
                  className={`flex flex-col items-center gap-0.5 border-l border-line px-0.5 py-1.5 text-center ${esHoy ? "rounded-md bg-accent-soft" : ""}`}>
                  <span className={`font-mono text-xs ${w.tipo === "pausa" ? "text-muted" : esHoy ? "font-semibold text-accent" : ""}`}>{w.tipo === "pausa" ? "—" : `S${w.numero}`}</span>
                  <span className="text-[10px] leading-tight text-muted">{fechaCorta(w.inicio)}</span>
                  {w.tipo === "pausa" && <span className="text-[10px] text-muted">pausa</span>}
                  {esHoy && <span className="text-[10px] font-semibold text-accent">hoy</span>}
                </div>
              );
            })}
            {S.map((w, i) => {
              const hs = H.filter((h) => h.fecha >= w.inicio && h.fecha <= w.fin);
              return (
                <div key={`h-${w.id}`} style={{ gridColumn: i + 1, gridRow: 3 }} className="flex min-h-6 flex-col items-center gap-1">
                  {hs.map((h) => (
                    <span key={h.id} title={`${fechaCorta(h.fecha)} · ${h.titulo} (${ESTADOS_HITO[h.estado]?.label})`}
                      className={`block h-3 w-3 rotate-45 ${h.tipo === "entrega" ? "bg-bad" : h.estado === "cumplido" ? "bg-ok" : "bg-warn"}`} />
                  ))}
                </div>
              );
            })}
          </div>
          <div className="mt-3 flex flex-wrap gap-4 text-xs text-muted">
            <span className="flex items-center gap-1.5"><span className="block h-2.5 w-2.5 rotate-45 bg-bad" /> Entrega</span>
            <span className="flex items-center gap-1.5"><span className="block h-2.5 w-2.5 rotate-45 bg-warn" /> Hito previsto</span>
            <span className="flex items-center gap-1.5"><span className="block h-2.5 w-2.5 rotate-45 bg-ok" /> Hito cumplido</span>
            <span>Pasa el cursor sobre un rombo para ver el hito.</span>
          </div>
        </div>
      </Seccion>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Seccion titulo="Hitos">
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted">
                <tr className="border-b border-line">
                  <th className="px-4 py-2.5 font-medium">Fecha</th>
                  <th className="px-4 py-2.5 font-medium">Hito</th>
                  <th className="px-4 py-2.5 font-medium">Estado</th>
                </tr>
              </thead>
              <tbody>
                {H.map((h) => {
                  const vencido = h.estado === "previsto" && h.fecha < hoy;
                  return (
                    <tr key={h.id} className="border-b border-line align-top last:border-0">
                      <td className="whitespace-nowrap px-4 py-3 tabular">{fechaCorta(h.fecha)}</td>
                      <td className="px-4 py-3">
                        <div className="font-medium">{h.titulo}</div>
                        <div className="mt-1 flex flex-wrap gap-1.5">
                          <Chip tono={h.tipo === "entrega" ? "bad" : "muted"}>{TIPOS_HITO[h.tipo]}</Chip>
                          {h.publicable && <Chip tono="acc">Visible al cliente</Chip>}
                          {vencido && <Chip tono="warn">Fecha pasada</Chip>}
                        </div>
                        {h.notas && <div className="mt-1 text-xs text-muted">{h.notas}</div>}
                      </td>
                      <td className="px-4 py-3">
                        {esPm ? (
                          <>
                          <form key={`${h.id}-${h.estado}-${h.fecha}-${h.publicable}`} action={actualizarHito} className="flex flex-col gap-1.5">
                            <input type="hidden" name="ruta" value={ruta} />
                            <input type="hidden" name="id" value={h.id} />
                            <select name="estado" defaultValue={h.estado} className="input py-1" aria-label={`Estado de ${h.titulo}`}>
                              {Object.entries(ESTADOS_HITO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                            </select>
                            <input type="date" name="fecha" defaultValue={h.fecha} className="input py-1" aria-label={`Fecha de ${h.titulo}`} />
                            <label className="flex items-center gap-1.5 text-xs"><input type="checkbox" name="publicable" defaultChecked={h.publicable} /> Visible al cliente</label>
                            <button className="btn-ghost justify-center py-1 text-xs" type="submit">Guardar</button>
                          </form>
                          <form action={eliminarHito} className="mt-1 text-right">
                            <input type="hidden" name="ruta" value={ruta} />
                            <input type="hidden" name="id" value={h.id} />
                            <button className="text-xs text-bad" type="submit">Eliminar</button>
                          </form>
                          </>
                        ) : (
                          <Chip tono={ESTADOS_HITO[h.estado]?.tono}>{ESTADOS_HITO[h.estado]?.label}</Chip>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Seccion>

        <Seccion titulo={`Sesión semanal · ${sesion.numero ? `semana ${sesion.numero}` : ""}`}>
          <form action={guardarSemana} className="card flex flex-col gap-3 p-5">
            <input type="hidden" name="ruta" value={ruta} />
            <input type="hidden" name="id" value={sesion.id} />
            <p className="text-xs text-muted">{fechaCorta(sesion.inicio)} – {fechaCorta(sesion.fin)} · Interno del equipo: no llega al portal.</p>
            <label htmlFor="agenda" className="text-sm font-medium">Agenda</label>
            <textarea id="agenda" name="agenda" rows={4} defaultValue={sesion.agenda ?? ""} className="input" placeholder="Temas: avance de entrevistas, documentos pendientes, bloqueos…" />
            <label htmlFor="acuerdos" className="text-sm font-medium">Acuerdos y responsables</label>
            <textarea id="acuerdos" name="acuerdos" rows={4} defaultValue={sesion.acuerdos ?? ""} className="input" placeholder="Qué se acordó, quién y para cuándo" />
            <button className="btn self-start" type="submit">Guardar sesión</button>
          </form>
          {anteriores.length > 0 && (
            <div className="card divide-y divide-line">
              {anteriores.map((w) => (
                <details key={w.id} className="px-4 py-3 text-sm">
                  <summary className="cursor-pointer font-medium">Semana {w.numero} · {fechaCorta(w.inicio)}</summary>
                  {w.agenda && <p className="mt-2 whitespace-pre-line text-muted"><span className="font-medium text-fg">Agenda: </span>{w.agenda}</p>}
                  {w.acuerdos && <p className="mt-2 whitespace-pre-line text-muted"><span className="font-medium text-fg">Acuerdos: </span>{w.acuerdos}</p>}
                </details>
              ))}
            </div>
          )}
        </Seccion>
      </div>

      <Seccion titulo="Fases">
        <div className="grid gap-4 md:grid-cols-2">
          {F.map((f) => {
            const ws = S.filter((w) => w.fase_id === f.id && w.tipo === "trabajo");
            const hechas = ws.filter((w) => w.fin < hoy).length;
            return (
              <div key={f.id} className="card flex flex-col gap-3 p-5" style={{ borderTop: `3px solid ${colorFase(f.id)}` }}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-display font-semibold">{f.nombre}</span>
                  <span className="text-xs text-muted tabular">{hechas}/{ws.length} semanas</span>
                </div>
                <div className="flex h-2 overflow-hidden rounded-full bg-surface-2">
                  <span style={{ width: `${ws.length ? (hechas / ws.length) * 100 : 0}%`, background: colorFase(f.id) }} />
                </div>
                {esPm ? (
                  <form action={actualizarFase} className="flex flex-col gap-2">
                    <input type="hidden" name="ruta" value={ruta} />
                    <input type="hidden" name="id" value={f.id} />
                    <input name="nombre" defaultValue={f.nombre} className="input" aria-label="Nombre de la fase" />
                    <div className="grid grid-cols-2 gap-2">
                      <input type="date" name="inicio" defaultValue={f.inicio} className="input" aria-label="Inicio" />
                      <input type="date" name="fin" defaultValue={f.fin} className="input" aria-label="Fin" />
                    </div>
                    <input name="nota" defaultValue={f.nota ?? ""} placeholder="Nota" className="input" aria-label="Nota" />
                    <button className="btn-ghost self-start" type="submit">Guardar fase</button>
                  </form>
                ) : null}
                {esPm ? (
                  <form action={eliminarFase}>
                    <input type="hidden" name="ruta" value={ruta} />
                    <input type="hidden" name="id" value={f.id} />
                    <button className="text-xs text-bad" type="submit">Eliminar fase</button>
                  </form>
                ) : (
                  <p className="text-sm text-muted">{fechaCorta(f.inicio)} – {fechaCorta(f.fin)}{f.nota ? ` · ${f.nota}` : ""}</p>
                )}
              </div>
            );
          })}
        </div>
        {esPm && (
          <div className="card flex flex-col gap-3 p-4">
            <form action={regenerarSemanas} className="flex flex-wrap items-center justify-between gap-3">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="proyecto_id" value={p.id} />
              <span className="text-xs text-muted">Tras cambiar fechas de fases o pausas (en la ficha), regenera las semanas. Se conservan agendas y acuerdos y se renumera.</span>
              <button className="btn-ghost" type="submit">Regenerar semanas</button>
            </form>
          </div>
        )}
      </Seccion>
    </>
  );
}
