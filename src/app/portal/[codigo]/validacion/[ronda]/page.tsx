import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { BloqueInforme } from "@/components/Informe";
import { MatrizRonda, NotaVista, SeccionConCambios } from "@/components/Ronda";
import { Chip } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, hoyCaracas } from "@/lib/datos";
import { requerirCliente } from "@/lib/sesion";
import { CONSOLIDADO, ESTADOS_RONDA, VEREDICTOS, diasHabiles, extractoBloque, idBloque, type RondaDatos, type Veredicto } from "@/lib/validacion-campos";
import { borrarNota, confirmarValidacion, enviarValidacion, guardarNota, guardarVeredicto, pedirEnlaceConfirmar } from "../../actions";

/**
 * Ronda de validación del comité (spec-portal §3.10.2). Pantalla prioritaria en el teléfono: una tarjeta por sección
 * con el veredicto en tres botones, «Anotar» en cada bloque y el resumen antes de enviar.
 */
export default async function RondaPortal({ params, searchParams }: PageProps<"/portal/[codigo]/validacion/[ronda]">) {
  await requerirCliente();
  const { codigo, ronda } = await params;
  const sp = await searchParams;
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("ronda_datos", { p_ronda: ronda });
  if (error || !data) notFound();
  const d = data as RondaDatos;
  const base = `/portal/${codigo.toUpperCase()}`;
  const ruta = `${base}/validacion/${ronda}`;
  const mio = d.integrantes.find((x) => x.yo);
  const editar = d.yo.puede_editar;
  const secs = d.documento.secciones.filter((x) => d.ronda.secciones.includes(x.codigo));
  const fuera = d.documento.secciones.filter((x) => !d.ronda.secciones.includes(x.codigo));
  const quedan = diasHabiles(hoyCaracas(), d.ronda.plazo, d.proyecto.pausas);
  const con = (sec: string) => d.notas.filter((n) => n.seccion === sec);
  const oculto = (extra: Record<string, string>) => <>{Object.entries({ ruta, ronda, ...extra }).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}</>;
  const conVeredicto = mio ? secs.filter((x) => mio.veredictos[x.codigo]).length : 0;
  const sinNota = mio ? secs.filter((x) => ["ajustes", "no_valida"].includes(mio.veredictos[x.codigo]) && !con(x.codigo).some((n) => n.mia)) : [];
  const ajustes = d.ronda.estado === "en_confirmacion" ? secs.filter((x) => d.consolidado[x.codigo] === "con_ajustes") : [];

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <Link href={`${base}/validacion`} className="text-xs text-muted">← Validación</Link>
      <header className="flex flex-col gap-1.5">
        <span className="flex flex-wrap items-center gap-2 text-xs text-muted">{d.entregable.codigo} · ronda {d.ronda.numero} · versión {d.version.etiqueta}<Chip tono={ESTADOS_RONDA[d.ronda.estado].tono}>{d.ronda.estado === "cerrada" ? (d.ronda.resultado === "validada" ? "Validada" : "No validada") : ESTADOS_RONDA[d.ronda.estado].label}</Chip></span>
        <h1 className="font-display text-xl font-semibold">{d.entregable.titulo}</h1>
      </header>

      {/* Banda de avance y plazo */}
      {d.ronda.estado === "abierta" && (
        <div className="sticky top-[6.5rem] z-10 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line bg-surface p-3 text-sm shadow-sm">
          {mio && <span><b>{conVeredicto} de {secs.length}</b> secciones con tu veredicto</span>}
          <span className={quedan < 0 ? "text-bad" : quedan <= 1 ? "text-warn" : "text-muted"}>Plazo: {fechaCorta(d.ronda.plazo)} · {quedan >= 0 ? `quedan ${quedan} día(s) hábil(es)` : `venció hace ${-quedan} día(s) hábil(es)`}</span>
        </div>
      )}

      {/* Mensaje según el momento de la ronda */}
      {d.yo.integrante && d.ronda.estado === "abierta" && !editar && <p className="rounded-md bg-ok-soft p-3 text-sm">Enviaste tu validación{mio?.enviada_en ? ` el ${fechaCorta(diaCaracas(mio.enviada_en))}` : ""}. Lo enviado no se edita; si necesitas cambiar algo, pídelo al equipo UCAB.</p>}
      {d.ronda.estado === "en_revision_ucab" && <p className="rounded-md bg-info-soft p-3 text-sm">Todas las integrantes enviaron. UCAB está respondiendo las notas{d.ronda.plazo_respuesta ? ` (antes del ${fechaCorta(d.ronda.plazo_respuesta)})` : ""}.</p>}
      {d.ronda.estado === "cerrada" && <p className="rounded-md bg-ok-soft p-3 text-sm">La ronda cerró{d.ronda.cerrada_en ? ` el ${fechaCorta(diaCaracas(d.ronda.cerrada_en))}` : ""}. <Link href={`${ruta}/acta`} className="font-semibold text-accent">Ver el acta →</Link></p>}

      {/* Confirmación de los ajustes en la versión nueva */}
      {d.ronda.estado === "en_confirmacion" && d.documento_final && (
        <section className="card flex flex-col gap-4 p-4">
          <h2 className="font-display text-lg font-semibold">Confirmación · versión {d.version_final?.etiqueta}</h2>
          <p className="text-sm text-muted">UCAB incorporó los ajustes en la versión {d.version_final?.etiqueta}. Revisa los cambios en las secciones con ajustes: lo nuevo o cambiado está marcado y puedes ver cómo estaba antes.</p>
          {ajustes.map((x) => (
            <div key={x.codigo} className="flex flex-col gap-3 border-t border-line pt-3">
              <b>{x.codigo}. {x.titulo}</b>
              <SeccionConCambios d={d} codigo={x.codigo} />
              {con(x.codigo).filter((n) => n.estado !== "borrador").map((n) => <NotaVista key={n.id} n={n} />)}
            </div>
          ))}
          {d.yo.puede_confirmar ? (
            d.yo.reciente ? (
              <form action={confirmarValidacion} className="flex flex-col gap-2 border-t border-line pt-3">
                {oculto({})}
                <p className="text-sm">Al confirmar dejas constancia de que la versión {d.version_final?.etiqueta} recoge los ajustes. Queda registrado quién confirmó y cuándo.</p>
                <button className="btn self-start">Confirmo</button>
              </form>
            ) : (
              <form action={pedirEnlaceConfirmar} className="flex flex-col gap-2 border-t border-line pt-3">
                {oculto({})}
                <p className="text-sm">Para confirmar necesitamos verificar que eres tú: te enviamos un enlace a tu correo y, al abrirlo en este navegador, vuelves aquí para pulsar «Confirmo».</p>
                <button className="btn self-start">Recibir el enlace para confirmar</button>
              </form>
            )
          ) : d.yo.integrante ? <p className="text-sm text-muted">{mio?.estado === "confirmada" ? `Confirmaste el ${fechaCorta(diaCaracas(mio.confirmada_en!))}.` : "No tienes nada que confirmar."} Faltan {d.integrantes.filter((x) => x.estado !== "confirmada").length} confirmación(es).</p> : null}
        </section>
      )}

      {/* Avance del comité (lo enviado) */}
      {d.ronda.estado !== "abierta" || !d.yo.integrante ? (
        <section className="card flex flex-col gap-2 p-4">
          <h2 className="font-display text-lg font-semibold">Veredictos del comité</h2>
          <MatrizRonda d={d} />
        </section>
      ) : null}

      {/* Secciones de la ronda */}
      {d.ronda.estado !== "en_confirmacion" && secs.map((sec) => {
        const ns = con(sec.codigo);
        const v = mio?.veredictos[sec.codigo] as Veredicto | undefined;
        return (
          <section key={sec.codigo} id={`s-${sec.codigo}`} className="informe-seccion flex scroll-mt-40 flex-col gap-4">
            <h2 className="font-display text-xl font-semibold">{sec.codigo}. {sec.titulo}</h2>
            {sec.bloques.length ? sec.bloques.map((b, i) => (
              <div key={idBloque(b, i)} className="flex flex-col gap-1">
                <BloqueInforme b={b} />
                {editar && (
                  <details className="no-imprimir self-start text-xs">
                    <summary className="cursor-pointer text-accent">Anotar</summary>
                    <form action={guardarNota} className="mt-2 flex w-[min(36rem,90vw)] flex-col gap-2 rounded-md border border-line bg-surface p-3">
                      {oculto({ seccion: sec.codigo, ancla_id: idBloque(b, i), ancla_texto: extractoBloque(b) })}
                      <span className="italic text-muted">«{extractoBloque(b)}»</span>
                      <textarea name="texto" required className="input min-h-20 text-sm" placeholder="Qué falta, qué no es exacto o qué precisar en este bloque" aria-label="Nota sobre el bloque" />
                      <label className="flex items-center gap-2"><input type="checkbox" name="tipo" value="consulta" /> Es una consulta a UCAB</label>
                      <button className="btn self-start py-1 text-xs">Guardar nota</button>
                    </form>
                  </details>
                )}
              </div>
            )) : <p className="text-sm text-muted">Sección sin contenido.</p>}

            <div className="no-imprimir flex flex-col gap-3 rounded-md border border-line bg-surface p-3 text-sm">
              {d.ronda.preguntas[sec.codigo] && <p className="rounded-md bg-accent-soft p-2"><span className="text-xs text-muted">Pregunta guía</span><br />{d.ronda.preguntas[sec.codigo]}</p>}
              {editar ? (
                <form action={guardarVeredicto} className="flex flex-col gap-2">
                  {oculto({ seccion: sec.codigo })}
                  <span className="text-xs text-muted">Tu veredicto {v ? "(puedes cambiarlo hasta enviar)" : ""}</span>
                  <div className="grid grid-cols-3 gap-2">
                    {(Object.keys(VEREDICTOS) as Veredicto[]).map((k) => (
                      <button key={k} name="veredicto" value={k} aria-pressed={v === k}
                        className={`rounded-md border px-2 py-2.5 text-center text-sm ${v === k ? (k === "valida" ? "border-ok bg-ok-soft font-semibold" : k === "ajustes" ? "border-warn bg-warn-soft font-semibold" : "border-bad bg-bad-soft font-semibold") : "border-line"}`}>
                        {VEREDICTOS[k].label}
                      </button>
                    ))}
                  </div>
                  {v && v !== "valida" && !ns.some((n) => n.mia) && <span className="text-xs text-warn">«{VEREDICTOS[v].label}» exige al menos una nota en esta sección.</span>}
                </form>
              ) : v ? <span>Tu veredicto: <Chip tono={VEREDICTOS[v].tono}>{VEREDICTOS[v].label}</Chip></span> : null}
              {d.ronda.estado !== "abierta" && d.consolidado[sec.codigo] && <span>Consolidado: <Chip tono={CONSOLIDADO[d.consolidado[sec.codigo]].tono}>{CONSOLIDADO[d.consolidado[sec.codigo]].label}</Chip></span>}

              {ns.map((n) => (
                <NotaVista key={n.id} n={n}>
                  {editar && n.mia && n.estado === "borrador" && <form action={borrarNota}>{oculto({ nota: n.id, seccion: sec.codigo })}<button className="text-xs text-bad">Borrar</button></form>}
                </NotaVista>
              ))}
              {!ns.length && !editar && <p className="text-xs text-muted">Sin notas.</p>}
              {editar && (
                <details className="text-xs">
                  <summary className="cursor-pointer text-accent">Nota sobre toda la sección</summary>
                  <form action={guardarNota} className="mt-2 flex flex-col gap-2">
                    {oculto({ seccion: sec.codigo, ancla_id: "", ancla_texto: "" })}
                    <textarea name="texto" required className="input min-h-20 text-sm" aria-label={`Nota sobre la sección ${sec.codigo}`} />
                    <label className="flex items-center gap-2"><input type="checkbox" name="tipo" value="consulta" /> Es una consulta a UCAB</label>
                    <button className="btn self-start py-1 text-xs">Guardar nota</button>
                  </form>
                </details>
              )}
            </div>
          </section>
        );
      })}
      {fuera.length > 0 && d.ronda.estado !== "en_confirmacion" && <p className="text-xs text-muted">Fuera de esta ronda: {fuera.map((x) => `${x.codigo}. ${x.titulo}`).join(" · ")}.</p>}

      {/* Resumen antes de enviar */}
      {editar && mio && (
        <section id="enviar" className="card flex flex-col gap-3 p-4">
          <h2 className="font-display text-lg font-semibold">Revisar y enviar</h2>
          <ul className="flex flex-col gap-1 text-sm">
            {secs.map((x) => {
              const v = mio.veredictos[x.codigo] as Veredicto | undefined;
              const n = con(x.codigo).filter((y) => y.mia).length;
              return <li key={x.codigo} className="flex flex-wrap items-center gap-2"><a href={`#s-${x.codigo}`} className="hover:text-accent">{x.codigo}. {x.titulo}</a>{v ? <Chip tono={VEREDICTOS[v].tono}>{VEREDICTOS[v].label}</Chip> : <Chip tono="bad">Falta el veredicto</Chip>}<span className="text-xs text-muted">{n} nota(s)</span></li>;
            })}
          </ul>
          {sinNota.length > 0 && <p className="text-xs text-warn">Un ajuste sin nota no deja enviar: anota {sinNota.map((x) => x.codigo).join(", ")}.</p>}
          <form action={enviarValidacion} className="flex flex-col gap-2">
            {oculto({})}
            <p className="text-xs text-muted">Al enviar, tus notas las ven el resto del comité y UCAB, y ya no puedes editarlas.</p>
            <button className="btn self-start" disabled={conVeredicto < secs.length || sinNota.length > 0}>Enviar mi validación</button>
          </form>
        </section>
      )}
    </>
  );
}
