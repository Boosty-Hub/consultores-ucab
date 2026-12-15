import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { MatrizRonda, NotaVista } from "@/components/Ronda";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, hoyCaracas, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { CONSOLIDADO, ESTADOS_RONDA, ESTADOS_VALIDACION, diasHabiles, type RondaDatos } from "@/lib/validacion-campos";
import { aConfirmacion, cancelarRonda, cerrarRonda, guardarResumen, reabrirValidacion, responderNota } from "../actions";

/** Ronda de validación, lado UCAB (secretaría técnica): matriz, notas por responder y los pasos de la ronda. */
export default async function RondaEquipo({ params, searchParams }: PageProps<"/p/[codigo]/validacion/[ronda]">) {
  const { codigo, ronda } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") notFound();
  const esPm = rol === "socio_admin" || rol === "pm";
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("ronda_datos", { p_ronda: ronda });
  if (error || !data) notFound();
  const d = data as RondaDatos;
  const e = s.schema("entregables");
  const [{ data: vals }, { data: vers }] = await Promise.all([
    e.from("validacion").select("id, perfil_id, estado").eq("ronda_id", ronda),
    e.from("version").select("id, numero, etiqueta, publicacion(id, retirada_en)").eq("entregable_id", d.ronda.entregable_id).gt("numero", d.version.numero).order("numero", { ascending: false }),
  ]);
  const publicadas = ((vers ?? []) as unknown as { id: string; numero: number; etiqueta: string; publicacion: { id: string; retirada_en: string | null }[] | { id: string; retirada_en: string | null } | null }[])
    .filter((v) => [v.publicacion].flat().some((x) => x && !x.retirada_en));
  const ruta = `/p/${p.codigo}/validacion/${ronda}`;
  const oculto = (extra: Record<string, string>) => <>{Object.entries({ ruta, ronda, ...extra }).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}</>;
  const secs = d.documento.secciones.filter((x) => d.ronda.secciones.includes(x.codigo));
  const porResp = d.notas.filter((n) => n.estado === "por_revisar").length;
  const c = Object.values(d.consolidado);
  const todasValidadas = c.length > 0 && c.every((x) => x === "validada");
  const hayNo = c.includes("no_validada"), hayAjustes = c.includes("con_ajustes");
  const pausas = ((p.config as { pausas?: { desde: string; hasta: string }[] }).pausas) ?? [];
  const q = diasHabiles(hoyCaracas(), d.ronda.plazo, pausas);
  const terminada = d.ronda.estado === "cerrada" || d.ronda.estado === "cancelada";

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <Link href={`/p/${p.codigo}/validacion`} className="text-xs text-muted">← Validación</Link>
        <span className="flex-1" />
        <Link href={`${ruta}/acta`} className="btn-ghost py-1 text-xs">{d.ronda.estado === "cerrada" ? "Acta" : "Borrador del acta"}</Link>
        {d.ronda.estado === "cerrada" && d.ronda.resultado === "validada" && <a href={`${ruta}/pdf?paquete=1`} className="btn-ghost py-1 text-xs">Paquete para Presidencia (PDF)</a>}
      </div>
      <header className="flex flex-col gap-1">
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted">{d.entregable.codigo} · ronda {d.ronda.numero} · versión {d.version.etiqueta}{d.version_final ? ` → ${d.version_final.etiqueta}` : ""}<Chip tono={ESTADOS_RONDA[d.ronda.estado].tono}>{d.ronda.estado === "cerrada" ? (d.ronda.resultado === "validada" ? "Validada" : "No validada") : ESTADOS_RONDA[d.ronda.estado].label}</Chip></span>
        <h1 className="font-display text-xl font-semibold">{d.entregable.titulo}</h1>
        <p className="text-sm text-muted">Abierta el {fechaCorta(diaCaracas(d.ronda.abierta_en))} · plazo del comité {fechaCorta(d.ronda.plazo)}{d.ronda.estado === "abierta" ? ` (${q >= 0 ? `${q} día(s) hábil(es)` : `vencido hace ${-q} día(s) hábil(es)`})` : ""}{d.ronda.plazo_respuesta ? ` · UCAB responde antes del ${fechaCorta(d.ronda.plazo_respuesta)}` : ""}</p>
        {d.ronda.motivo_cancelacion && <p className="text-sm text-bad">Cancelada: {d.ronda.motivo_cancelacion}</p>}
      </header>

      <Seccion titulo="Avance del comité">
        <div className="card flex flex-col gap-3 p-4">
          <MatrizRonda d={d} />
          <ul className="flex flex-col gap-1 text-sm">
            {d.integrantes.map((x) => {
              const va = (vals ?? []).find((y) => y.perfil_id === x.perfil_id);
              return (
                <li key={x.perfil_id} className="flex flex-wrap items-center gap-2">
                  {x.nombre} <Chip tono={ESTADOS_VALIDACION[x.estado].tono}>{ESTADOS_VALIDACION[x.estado].label}</Chip>
                  <span className="text-xs text-muted">{x.enviada_en ? `envió el ${fechaCorta(diaCaracas(x.enviada_en))}` : ""}{x.confirmada_en ? ` · confirmó el ${fechaCorta(diaCaracas(x.confirmada_en))}` : ""}</span>
                  {esPm && va && x.estado === "enviada" && (d.ronda.estado === "abierta" || d.ronda.estado === "en_revision_ucab") && (
                    <form action={reabrirValidacion}>{oculto({ validacion: va.id })}<button className="text-xs text-accent">Reabrir (a su pedido)</button></form>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      </Seccion>

      <Seccion titulo={`Notas del comité${porResp ? ` · ${porResp} por responder` : ""}`}>
        <p className="text-sm text-muted">Las notas aparecen cuando cada integrante envía. «No se incorpora» exige el motivo. La respuesta la ve el comité en su portal.</p>
        {secs.map((sec) => {
          const ns = d.notas.filter((n) => n.seccion === sec.codigo);
          return (
            <div key={sec.codigo} className="card flex flex-col gap-2 p-4">
              <span className="flex flex-wrap items-center gap-2"><b>{sec.codigo}. {sec.titulo}</b><Chip tono={CONSOLIDADO[d.consolidado[sec.codigo] ?? "en_validacion"].tono}>{CONSOLIDADO[d.consolidado[sec.codigo] ?? "en_validacion"].label}</Chip></span>
              {d.ronda.preguntas[sec.codigo] && <p className="text-xs text-muted">Pregunta guía: {d.ronda.preguntas[sec.codigo]}</p>}
              {ns.map((n) => (
                <NotaVista key={n.id} n={n}>
                  {!terminada && n.estado !== "confirmada" && (
                    <form action={responderNota} className="flex flex-col gap-2" key={`${n.id}-${n.estado}`}>
                      {oculto({ nota: n.id })}
                      <textarea name="respuesta" defaultValue={n.respuesta ?? ""} className="input min-h-16 text-sm" placeholder="Respuesta para el comité: dónde se incorporó o por qué no" aria-label="Respuesta" />
                      <div className="flex flex-wrap gap-2">
                        <button name="estado" value="se_incorpora" className="btn py-1 text-xs">Se incorpora</button>
                        <button name="estado" value="no_se_incorpora" className="btn-ghost py-1 text-xs">No se incorpora</button>
                        <button name="estado" value="requiere_consulta" className="btn-ghost py-1 text-xs">Requiere consulta</button>
                      </div>
                    </form>
                  )}
                </NotaVista>
              ))}
              {!ns.length && <p className="text-xs text-muted">Sin notas.</p>}
            </div>
          );
        })}
      </Seccion>

      {esPm && !terminada && (
        <Seccion titulo="Siguiente paso">
          <div className="card flex flex-col gap-3 p-4 text-sm">
            {d.ronda.estado === "abierta" && <p className="text-muted">El comité está revisando. Cuando todas envíen, la ronda pasa a «UCAB responde las notas».</p>}
            {d.ronda.estado === "en_revision_ucab" && (
              <>
                {porResp > 0 && <p className="text-warn">Faltan {porResp} nota(s) por responder.</p>}
                {todasValidadas && (
                  <form action={cerrarRonda} className="flex flex-col gap-2">
                    {oculto({ resultado: "validada" })}
                    <p>Todas las secciones quedaron validadas sin ajustes: la ronda se cierra con la versión {d.version.etiqueta}.</p>
                    <textarea name="resumen" defaultValue={d.ronda.resumen ?? ""} className="input min-h-24" placeholder="Resumen ejecutivo para Presidencia (va en el acta y en el paquete)" aria-label="Resumen ejecutivo" />
                    <button className="btn self-start">Cerrar como validada</button>
                  </form>
                )}
                {hayAjustes && !hayNo && (
                  <form action={aConfirmacion} className="flex flex-col gap-2">
                    {oculto({})}
                    <p>Hay secciones con ajustes: incorpora lo que corresponda en el editor, congela y publica la versión siguiente (pasa por la guardia), y pasa a confirmación con ella.</p>
                    {publicadas.length ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <select name="version" className="input w-auto py-1" aria-label="Versión con los ajustes">{publicadas.map((v) => <option key={v.id} value={v.id}>{v.etiqueta}</option>)}</select>
                        <button className="btn py-1">Pasar a confirmación</button>
                      </div>
                    ) : <p className="text-xs text-muted">Todavía no hay una versión posterior publicada en el portal. <Link href={`/p/${p.codigo}/informe/${d.ronda.entregable_id}`} className="text-accent">Ir al editor</Link>.</p>}
                  </form>
                )}
                {hayNo && (
                  <form action={cerrarRonda} className="flex flex-col gap-2">
                    {oculto({ resultado: "no_validada" })}
                    <p>Hay secciones no validadas: la ronda se cierra como no validada, se rehacen y vuelven a una ronda nueva con la versión corregida.</p>
                    <input type="hidden" name="resumen" value={d.ronda.resumen ?? ""} />
                    <button className="btn-ghost self-start">Cerrar como no validada</button>
                  </form>
                )}
              </>
            )}
            {d.ronda.estado === "en_confirmacion" && <p className="text-muted">El comité revisa las diferencias de la versión {d.version_final?.etiqueta} y confirma. Con todas las confirmaciones la ronda se cierra sola y la versión queda validada.</p>}
            {d.ronda.estado !== "en_revision_ucab" && (
              <form action={guardarResumen} className="flex flex-col gap-2 border-t border-line pt-3">
                {oculto({})}
                <textarea name="resumen" defaultValue={d.ronda.resumen ?? ""} className="input min-h-24" placeholder="Resumen ejecutivo para Presidencia (va en el acta y en el paquete)" aria-label="Resumen ejecutivo" />
                <button className="btn-ghost self-start py-1 text-xs">Guardar el resumen</button>
              </form>
            )}
            <details className="border-t border-line pt-3">
              <summary className="cursor-pointer text-xs text-bad">Cancelar la ronda</summary>
              <form action={cancelarRonda} className="mt-2 flex flex-wrap gap-2">
                {oculto({})}
                <input name="motivo" required className="input flex-1 py-1" placeholder="Motivo (queda en el historial)" aria-label="Motivo" />
                <button className="btn-ghost py-1 text-xs">Cancelar</button>
              </form>
            </details>
          </div>
        </Seccion>
      )}
      {esPm && d.ronda.estado === "cerrada" && (
        <form action={guardarResumen} className="card flex flex-col gap-2 p-4">
          {oculto({})}
          <b className="text-sm">Resumen ejecutivo para Presidencia</b>
          <textarea name="resumen" defaultValue={d.ronda.resumen ?? ""} className="input min-h-24" aria-label="Resumen ejecutivo" />
          <button className="btn-ghost self-start py-1 text-xs">Guardar el resumen</button>
        </form>
      )}
    </>
  );
}
