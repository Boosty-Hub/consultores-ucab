import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { DocumentoInforme } from "@/components/Informe";
import { Imprimir } from "@/components/Imprimir";
import { Chip, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import type { EntregableR } from "@/lib/informe-campos";
import { CONTROLES, contextoGuardia, revisarGuardia, type Falla, type Guardia } from "@/lib/guardia";
import { cambiarPublicacion, permitirWord, publicarVersion, responderObservacion } from "../../../actions";

type Obs = { id: string; seccion_codigo: string; seccion_titulo: string; tipo: "valida" | "observa"; texto: string | null; autor_id: string; creado_en: string; estado: "abierta" | "atendida" | "no_procede"; respuesta: string | null; respondida_por: string | null; respondida_en: string | null };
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

const ESTADO_OBS = { abierta: { label: "Por responder", tono: "warn" }, atendida: { label: "Atendida", tono: "ok" }, no_procede: { label: "No procede", tono: "muted" } } as const;

/** Versión congelada: se muestra tal como se guardó, con su huella (sha-256). Desde aquí se publica al portal y se responde al comité. */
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
  const [{ data: pub }, { data: perfiles }] = await Promise.all([
    e.from("publicacion").select("id, con_citas, recibe_observaciones, publicada_en, retirada_en, guardia, permite_docx").eq("version_id", v.id).maybeSingle(),
    s.schema("core").from("perfil").select("id, nombre"),
  ]);
  const { data: obs } = pub ? await e.from("observacion").select("id, seccion_codigo, seccion_titulo, tipo, texto, autor_id, creado_en, estado, respuesta, respondida_por, respondida_en").eq("publicacion_id", pub.id).order("creado_en") : { data: [] };
  const O = (obs ?? []) as Obs[];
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
        {vigente && <Chip tono="info">En el portal del cliente{pub.recibe_observaciones ? "" : " · cerrada a observaciones"}</Chip>}
        <span className="flex-1" />
        <a href={`${ruta}/word`} className="btn-ghost py-1 text-xs">Descargar Word</a>
        <Imprimir />
      </div>

      <div className="no-imprimir">
        <Seccion titulo="Revisión del cliente">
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
                  <p className="text-muted">{pub?.retirada_en ? `Estuvo en el portal hasta el ${fechaCorta(diaCaracas(pub.retirada_en))}. ` : ""}Al publicar, el comité validador del cliente la ve en su portal y valida u observa cada sección. Si había otra versión de este entregable publicada, se retira.</p>
                  <label className="flex items-start gap-2"><input type="checkbox" name="con_citas" defaultChecked={pub?.con_citas ?? false} className="mt-1" /> Mostrar al cliente las citas textuales de los hallazgos (ya con los nombres ocultos). Sin marcar, el cliente ve el hallazgo sin la cita.</label>
                  {gSin && gSin.confirmar + (gCon?.confirmar ?? 0) > 0 && <label className="flex items-start gap-2"><input type="checkbox" name="confirmo_nombres" className="mt-1" /> Confirmo que los nombres del directorio marcados arriba pueden salir al cliente.</label>}
                  <button className="btn self-start" disabled={!!gSin?.bloquea}>Publicar en el portal</button>
                </form>
              ) : <p className="text-muted">No está publicada en el portal. La publica un socio o el PM.</p>
            ) : (
              <>
                <p>Publicada el {fechaCorta(diaCaracas(pub.publicada_en))} · {pub.con_citas ? "con citas" : "sin citas textuales"} · {doc.secciones.length} secciones, {new Set(O.filter((o) => o.tipo === "valida").map((o) => o.seccion_codigo)).size} validadas por el cliente · {O.filter((o) => o.tipo === "observa" && o.estado === "abierta").length} observación(es) por responder.</p>
                {gPub && <p className="text-xs text-muted">Pasó la guardia de publicación{gPub.confirmar ? ` con ${gPub.confirmar} nombre(s) confirmados` : ""}{gPub.avisos ? ` y ${gPub.avisos} aviso(s)` : ""}.</p>}
                <p className="text-xs">
                  Word para el cliente: {pub.permite_docx ? <Chip tono="ok">activado</Chip> : <Chip tono="muted">desactivado</Chip>}{" "}
                  {validada ? "El comité validó todas las secciones." : "Se puede activar cuando el comité valide todas las secciones y no queden observaciones por responder."}
                </p>
                {esPm && (
                  <div className="flex flex-wrap gap-2">
                    {(pub.permite_docx || validada) && <form action={permitirWord}>{oculto({ id: pub.id, activar: pub.permite_docx ? "no" : "si" })}<button className="btn-ghost py-1 text-xs">{pub.permite_docx ? "Desactivar el Word" : "Permitir descargar en Word"}</button></form>}
                    <form action={cambiarPublicacion}>{oculto({ id: pub.id, accion: pub.recibe_observaciones ? "cerrar" : "abrir" })}<button className="btn-ghost py-1 text-xs">{pub.recibe_observaciones ? "Cerrar a observaciones" : "Volver a recibir observaciones"}</button></form>
                    <form action={cambiarPublicacion}>{oculto({ id: pub.id, accion: "retirar" })}<button className="btn-ghost py-1 text-xs">Retirar del portal</button></form>
                  </div>
                )}
              </>
            )}
            {O.length > 0 && (
              <div className="flex flex-col gap-3 border-t border-line pt-3">
                {doc.secciones.map((sec) => {
                  const os = O.filter((o) => o.seccion_codigo === sec.codigo);
                  if (!os.length) return null;
                  return (
                    <div key={sec.codigo} className="flex flex-col gap-2">
                      <b>{sec.codigo}. {sec.titulo}</b>
                      {os.map((o) => o.tipo === "valida" ? (
                        <p key={o.id} className="text-xs"><Chip tono="ok">Validada</Chip> por {nombre.get(o.autor_id) ?? "el cliente"} · {fechaCorta(diaCaracas(o.creado_en))}{o.texto ? ` · «${o.texto}»` : ""}</p>
                      ) : (
                        <div key={o.id} id={`o-${o.id}`} className="flex flex-col gap-1.5 rounded-md border border-line p-3">
                          <span className="text-xs text-muted"><Chip tono={ESTADO_OBS[o.estado].tono}>{ESTADO_OBS[o.estado].label}</Chip> {nombre.get(o.autor_id) ?? "Cliente"} · {fechaCorta(diaCaracas(o.creado_en))}</span>
                          <p className="whitespace-pre-line">{o.texto}</p>
                          <form action={responderObservacion} className="flex flex-col gap-2" key={`${o.id}-${o.estado}`}>
                            {oculto({ id: o.id })}
                            <textarea name="respuesta" defaultValue={o.respuesta ?? ""} className="input min-h-16" placeholder="Respuesta para el cliente: qué se cambió o por qué no procede" aria-label="Respuesta" />
                            <div className="flex flex-wrap items-center gap-2">
                              <button name="estado" value="atendida" className="btn py-1 text-xs">Atendida</button>
                              <button name="estado" value="no_procede" className="btn-ghost py-1 text-xs">No procede</button>
                              {o.estado !== "abierta" && <button name="estado" value="abierta" className="btn-ghost py-1 text-xs">Reabrir</button>}
                              {o.respondida_en && <span className="text-xs text-muted">Respondió {o.respondida_por ? nombre.get(o.respondida_por) : ""} · {fechaCorta(diaCaracas(o.respondida_en))}</span>}
                            </div>
                          </form>
                        </div>
                      ))}
                    </div>
                  );
                })}
                <p className="text-xs text-muted">Las correcciones se hacen en el editor y se congelan en una versión nueva; al publicarla, esta se retira del portal y lo observado queda aquí.</p>
              </div>
            )}
          </div>
        </Seccion>
      </div>

      <DocumentoInforme e={doc} pie={pie} />
    </>
  );
}
