import Link from "next/link";
import { Modal } from "@/components/Modal";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { DocumentoInforme } from "@/components/Informe";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import type { EntregableR } from "@/lib/informe-campos";
import { CONTROLES, contextoGuardia, revisarGuardia, type Falla, type Guardia } from "@/lib/guardia";
import { ESTADOS_RONDA, sumarHabiles, type EstadoRonda } from "@/lib/validacion-campos";
import { hoyCaracas } from "@/lib/datos";
import { cambiarPublicacion, permitirWord, publicarVersion } from "../../../actions";
import { abrirRonda } from "../../../../validacion/actions";
const NIVEL = { bloquea: { label: "Bloquea", tono: "bad" }, confirmar: { label: "Confirmar", tono: "warn" }, aviso: { label: "Aviso", tono: "muted" } } as const;

function ListaFallas({ fallas }: { fallas: Falla[] }) {
  return (
    <ul className="flex flex-col divide-y divide-line">
      {fallas.map((f, i) => (
        <li key={i} className="flex flex-col gap-0.5 py-2">
          <span className="flex flex-wrap items-center gap-2 text-xs"><Chip tono={NIVEL[f.nivel].tono}>{NIVEL[f.nivel].label}</Chip><b>{CONTROLES[f.control] ?? f.control}</b><span className="text-muted">{[f.seccion, f.donde].filter(Boolean).join(" · ")}</span></span>
          <span className="break-words text-xs">{f.hallado && <><b>«{f.hallado}»</b> en: </>}{f.fragmento}</span>
        </li>
      ))}
    </ul>
  );
}

/** Versión congelada: se muestra tal como se guardó, con su huella (sha-256). Desde aquí pasa la guardia, se publica al portal y se abre la ronda de validación. */
export default async function VersionInforme({ params, searchParams }: PageProps<"/p/[codigo]/informe/[id]/v/[n]">) {
  const { codigo, id, n } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") notFound();
  const esPm = rol === "socio_admin" || rol === "pm";
  const s = await supa();
  const e = s.schema("entregables");
  const { data: v } = await e.from("version").select("id, numero, etiqueta, motivo, contenido, hash, congelado_por, congelado_en").eq("entregable_id", id).eq("proyecto_id", p.id).eq("numero", Number(n) || 0).maybeSingle();
  if (!v) notFound();
  const [{ data: pub }, { data: perfiles }, { data: rondas }] = await Promise.all([
    e.from("publicacion").select("id, con_citas, publicada_en, retirada_en, guardia, permite_docx").eq("version_id", v.id).maybeSingle(),
    s.schema("core").from("perfil").select("id, nombre"),
    e.from("ronda").select("id, numero, estado, resultado, version_id, version_final_id, plazo").eq("entregable_id", id).order("numero", { ascending: false }),
  ]);
  const R = (rondas ?? []) as { id: string; numero: number; estado: EstadoRonda; resultado: string | null; version_id: string; version_final_id: string | null; plazo: string }[];
  const enCurso = R.find((r) => r.estado !== "cerrada" && r.estado !== "cancelada");
  const pausas = ((p.config as { pausas?: { desde: string; hasta: string }[] }).pausas) ?? [];
  const hoy = hoyCaracas();
  const nombre = new Map((perfiles ?? []).map((x) => [x.id as string, x.nombre as string]));
  const doc = v.contenido as EntregableR;
  const ruta = `/p/${p.codigo}/informe/${id}/v/${v.numero}`;
  const oculto = (extra: Record<string, string>) => <>{Object.entries({ ruta, proyecto_id: p.id, ...extra }).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}</>;
  const pie = (
    <footer className="border-t border-line pt-3 text-xs text-muted">
      Versión {v.etiqueta} · congelada el {fechaCorta(diaCaracas(v.congelado_en))}{v.congelado_por && nombre.get(v.congelado_por) ? ` por ${nombre.get(v.congelado_por)}` : ""} · {v.motivo}<br />
      Huella sha-256: <span className="break-all font-mono">{v.hash}</span>
    </footer>
  );
  const vigente = pub && !pub.retirada_en;
  // La guardia se calcula al abrir la versión (sin y con citas) para que el PM vea qué impediría publicarla.
  const ctxG = esPm && !vigente ? await contextoGuardia(s, p.id) : null;
  const gSin = ctxG ? revisarGuardia(doc, false, ctxG) : null;
  const gCon = ctxG ? revisarGuardia(doc, true, ctxG) : null;
  const clave = (f: Falla) => `${f.control}|${f.seccion}|${f.donde}|${f.fragmento}`;
  const soloConCitas = gSin && gCon ? gCon.fallas.filter((f) => f.nivel !== "aviso" && !gSin.fallas.some((x) => clave(x) === clave(f))) : [];
  const { data: validada } = vigente ? await e.rpc("publicacion_validada", { p_publicacion: pub.id }) : { data: false };
  const gPub = (pub?.guardia ?? null) as Guardia | null;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="no-imprimir flex flex-wrap items-center gap-3 text-sm">
        <Link href={`/p/${p.codigo}/informe/${id}`} className="text-xs text-muted">← Volver al editor</Link>
        {vigente && <Chip tono="info">En el portal del cliente</Chip>}
        <span className="flex-1" />
        <a href={`${ruta}/word`} className="btn-ghost py-1 text-xs">Descargar Word</a>
        <a href={`${ruta}/pdf`} className="btn py-1 text-xs">Descargar PDF</a>
      </div>

      <div className="no-imprimir">
        <Seccion titulo="Portal del cliente y validación">
          <div className="card flex flex-col gap-3 p-4 text-sm">
            {!vigente ? (
              esPm ? (
                <form action={publicarVersion} className="flex flex-col gap-2">
                  {oculto({ version_id: v.id })}
                  {gSin && (
                    <div className={`flex flex-col gap-1 rounded-md border p-3 ${gSin.bloquea ? "border-bad" : "border-line"}`}>
                      <b>Guardia de publicación</b>
                      <p className="text-xs text-muted">{gSin.bloquea ? `${gSin.bloquea} problema(s) impiden publicar. Corrige en el editor y congela otra versión.` : "Nada impide publicar esta versión."}{gSin.confirmar ? ` ${gSin.confirmar} nombre(s) del directorio para confirmar.` : ""}{gSin.avisos ? ` ${gSin.avisos} aviso(s).` : ""} Revisa códigos y marcas de evidencia, vocabulario vetado, datos personales, nombres, dotación bajo {ctxG?.umbral} personas y que las secciones estén validadas por el equipo.</p>
                      {gSin.fallas.length > 0 && <ListaFallas fallas={gSin.fallas} />}
                      {soloConCitas.length > 0 && (
                        <details className="text-xs"><summary className="cursor-pointer">Si publicas con citas: {soloConCitas.length} problema(s) más</summary><ListaFallas fallas={soloConCitas} /></details>
                      )}
                    </div>
                  )}
                  <p className="text-muted">{pub?.retirada_en ? `Estuvo en el portal hasta el ${fechaCorta(diaCaracas(pub.retirada_en))}. ` : ""}Al publicar, el comité y la enlace la ven en su portal (los lectores, solo cuando quede validada). Si había otra versión de este entregable publicada, se retira.</p>
                  <label className="flex items-start gap-2"><input type="checkbox" name="con_citas" defaultChecked={pub?.con_citas ?? false} className="mt-1" /> Mostrar al cliente las citas textuales de los hallazgos (ya con los nombres ocultos). Sin marcar, el cliente ve el hallazgo sin la cita.</label>
                  {gSin && gSin.confirmar + (gCon?.confirmar ?? 0) > 0 && <label className="flex items-start gap-2"><input type="checkbox" name="confirmo_nombres" className="mt-1" /> Confirmo que los nombres del directorio marcados arriba pueden salir al cliente.</label>}
                  <button className="btn self-start" disabled={!!gSin?.bloquea}>Publicar en el portal</button>
                </form>
              ) : <p className="text-muted">No está publicada en el portal. La publica un socio o el PM.</p>
            ) : (
              <>
                <p>Publicada el {fechaCorta(diaCaracas(pub.publicada_en))} · {pub.con_citas ? "con citas" : "sin citas textuales"} · {doc.secciones.length} secciones{validada ? " · validada por el comité" : ""}.</p>
                {gPub && <p className="text-xs text-muted">Pasó la guardia de publicación{gPub.confirmar ? ` con ${gPub.confirmar} nombre(s) confirmados` : ""}{gPub.avisos ? ` y ${gPub.avisos} aviso(s)` : ""}.</p>}
                <p className="text-xs">
                  Word para el cliente: {pub.permite_docx ? <Chip tono="ok">activado</Chip> : <Chip tono="muted">desactivado</Chip>}{" "}
                  {validada ? "La versión quedó validada por el comité." : "Se puede activar cuando una ronda de validación cierre con esta versión validada."}
                </p>
                {esPm && (
                  <div className="flex flex-wrap gap-2">
                    {(pub.permite_docx || validada) && <form action={permitirWord}>{oculto({ id: pub.id, activar: pub.permite_docx ? "no" : "si" })}<button className="btn-ghost py-1 text-xs">{pub.permite_docx ? "Desactivar el Word" : "Permitir descargar en Word"}</button></form>}
                    <form action={cambiarPublicacion}>{oculto({ id: pub.id, accion: "retirar" })}<button className="btn-ghost py-1 text-xs">Retirar del portal</button></form>
                  </div>
                )}
              </>
            )}
            <div className="flex flex-col gap-2 border-t border-line pt-3">
              <b>Validación del comité</b>
              {R.map((r) => (
                <Link key={r.id} href={`/p/${p.codigo}/validacion/${r.id}`} className="flex flex-wrap items-center gap-2 hover:text-accent">
                  Ronda {r.numero} <Chip tono={ESTADOS_RONDA[r.estado].tono}>{r.estado === "cerrada" ? (r.resultado === "validada" ? "Validada" : "No validada") : ESTADOS_RONDA[r.estado].label}</Chip>
                  <span className="text-xs text-muted">{r.version_id === v.id ? "sobre esta versión" : r.version_final_id === v.id ? "confirma esta versión" : "otra versión"}</span>
                </Link>
              ))}
              {!R.length && <p className="text-xs text-muted">Este entregable no ha pasado por una ronda de validación.</p>}
              {vigente && esPm && !enCurso && (
                <Modal boton={`Abrir una ronda de validación con ${v.etiqueta}`} titulo={`Abrir una ronda de validación · ${v.etiqueta}`} claseBoton="self-start">
                  <form action={abrirRonda} className="flex flex-col gap-3">
                    {oculto({ publicacion_id: pub.id, volver: ruta })}
                    <p className="text-xs text-muted">Entran como integrantes los usuarios del cliente con el rol «Comité validador». Cada una emite un veredicto por sección (valida, con ajustes o no valida) y anota lo que haga falta; sus notas son privadas hasta que envía.</p>
                    {doc.secciones.map((sec) => (
                      <div key={sec.codigo} className="flex flex-col gap-1">
                        <label className="flex items-center gap-2"><input type="checkbox" name="secciones" value={sec.codigo} defaultChecked /> {sec.codigo}. {sec.titulo}</label>
                        <input name={`pregunta_${sec.codigo}`} className="input ml-6 py-1 text-xs" placeholder="Pregunta guía para el comité (opcional)" aria-label={`Pregunta guía de la sección ${sec.codigo}`} />
                      </div>
                    ))}
                    <div className="flex flex-wrap gap-3">
                      <label className="flex flex-col gap-1 text-xs">Plazo del comité<input type="date" name="plazo" required defaultValue={sumarHabiles(hoy, 5, pausas)} className="input py-1" /></label>
                      <label className="flex flex-col gap-1 text-xs">UCAB responde antes del<input type="date" name="plazo_respuesta" defaultValue={sumarHabiles(hoy, 10, pausas)} className="input py-1" /></label>
                    </div>
                    <p className="text-xs text-muted">Propuesto: 5 días hábiles del proyecto (las pausas no cuentan).</p>
                    <button className="btn self-start">Abrir la ronda</button>
                  </form>
                </Modal>
              )}
              {enCurso && <p className="text-xs text-muted">Hay una ronda en curso: <Link href={`/p/${p.codigo}/validacion/${enCurso.id}`} className="text-accent">ir a la ronda {enCurso.numero}</Link>.</p>}
            </div>
          </div>
        </Seccion>
      </div>

      <DocumentoInforme e={doc} pie={pie} />
    </>
  );
}
