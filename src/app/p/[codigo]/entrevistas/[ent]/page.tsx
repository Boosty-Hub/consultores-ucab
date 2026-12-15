import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { ESTADOS_ENTREVISTA, NIVELES, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { mmss, type Hablante } from "@/lib/ingesta";
import { enmascarar, mascaraDe, ocultaNombres } from "@/lib/nombres";
import { supa } from "@/lib/supabase/server";
import { asignarFicha, generarMinuta, guardarCobertura, guardarMapa, guardarResumenManual, marcarRealizada, marcarRevisada } from "../actions";
import { promoverDesdeMinuta } from "../../hallazgos/actions";
import { CargaTranscripcion, CopiarTexto, RefrescoAuto } from "./Cliente";

type ConCita = { cita: string; segmento: number; inicio?: string; verificada?: boolean };
type MinutaC = {
  resumen?: string;
  notas_equipo?: string;
  hallazgos?: ({ dimension: string; tipo: string; afirmacion: string; sensible: boolean } & ConCita)[];
  actores?: ({ rol: string; relevancia: string } & ConCita)[];
  procesos?: ({ nombre: string; comentario: string } & ConCita)[];
  sistemas?: ({ nombre: string; comentario: string } & ConCita)[];
  fechas?: ({ fecha_o_periodo: string; contexto: string } & ConCita)[];
  tensiones?: ({ tema: string; descripcion: string } & ConCita)[];
  tono?: ({ bloque: string; semaforo: "verde" | "ambar" | "rojo"; justificacion: string } & ConCita)[];
  recomendaciones?: { texto: string; prioridad: string }[];
  pendientes?: string[];
  preguntas_para_documentos?: string[];
};

const FORMATOS: Record<string, string> = { fireflies_json: "Fireflies (JSON)", texto: "Texto", docx: "Word", vtt: "Subtítulos VTT", srt: "Subtítulos SRT" };
const SEMAFORO = { verde: "var(--ok)", ambar: "var(--warn)", rojo: "var(--bad)" };
const TIPO_TONO: Record<string, string> = { brecha: "bad", duplicidad: "warn", vacio: "bad", cuello_botella: "warn", tension: "warn", fortaleza: "ok" };

function Cita({ c }: { c: ConCita }) {
  return (
    <span className="mt-1 block text-xs text-muted">
      <span className="font-mono text-accent">#{c.segmento}{c.inicio ? ` · ${c.inicio}` : ""}</span> «{c.cita}»
    </span>
  );
}

function minutaATexto(codigo: string, m: MinutaC) {
  const l: string[] = [`MINUTA ${codigo}`, "", "Resumen", m.resumen ?? "", ""];
  const bloque = (t: string, items: string[]) => { if (items.length) l.push(t, ...items.map((x) => `- ${x}`), ""); };
  bloque("Hallazgos", (m.hallazgos ?? []).map((h) => `[${h.dimension}/${h.tipo}${h.sensible ? "/sensible" : ""}] ${h.afirmacion} («${h.cita}», ${h.inicio ?? "#" + h.segmento})`));
  bloque("Actores clave", (m.actores ?? []).map((a) => `${a.rol}: ${a.relevancia}`));
  bloque("Procesos", (m.procesos ?? []).map((a) => `${a.nombre}: ${a.comentario}`));
  bloque("Sistemas", (m.sistemas ?? []).map((a) => `${a.nombre}: ${a.comentario}`));
  bloque("Fechas", (m.fechas ?? []).map((a) => `${a.fecha_o_periodo}: ${a.contexto}`));
  bloque("Tensiones", (m.tensiones ?? []).map((a) => `${a.tema}: ${a.descripcion}`));
  bloque("Tono", (m.tono ?? []).map((a) => `${a.bloque}: ${a.semaforo} — ${a.justificacion}`));
  bloque("Recomendaciones", (m.recomendaciones ?? []).map((a) => `(${a.prioridad}) ${a.texto}`));
  bloque("Pendientes", m.pendientes ?? []);
  bloque("Preguntas para documentos", m.preguntas_para_documentos ?? []);
  if (m.notas_equipo) l.push("Lectura del equipo", m.notas_equipo);
  return l.join("\n");
}

export default async function Entrevista({ params, searchParams }: PageProps<"/p/[codigo]/entrevistas/[ent]">) {
  const { codigo, ent: entCodigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const s = await supa();
  const ev = s.schema("evidencia");
  const { data: e } = await ev.from("entrevista").select("*").eq("codigo", entCodigo.toUpperCase()).eq("proyecto_id", p.id).maybeSingle();
  if (!e) notFound();
  const ruta = `/p/${p.codigo}/entrevistas/${e.codigo}`;
  const [{ data: ings }, { data: mins }, { count: nSeg }] = await Promise.all([
    ev.from("ingesta").select("id, estado, formato, validacion, hablantes, creado_en").eq("entrevista_id", e.id).order("creado_en", { ascending: false }),
    ev.from("minuta").select("*").eq("entrevista_id", e.id).order("version", { ascending: false }),
    ev.from("segmento").select("id", { count: "exact", head: true }).eq("entrevista_id", e.id),
  ]);
  const ingVigente = (ings ?? []).find((i) => i.estado === "valida" || i.estado === "mapeada");
  const minuta = (mins ?? []).find((m) => m.estado !== "reemplazada");
  const crudo = (minuta?.contenido ?? {}) as MinutaC;
  const oculta = ocultaNombres(p);
  const contenido = enmascarar(crudo, await mascaraDe(p));
  const verif = (minuta?.verificacion ?? {}) as { citas?: Record<string, { total: number; verificadas: number }>; alertas?: string[] };
  const procesando = minuta?.estado === "procesando";
  const iaOn = p.config.ia_habilitada !== false;
  const estado = ESTADOS_ENTREVISTA[e.estado];
  const rol = await rolEnProyecto(p.id);
  const veEvidencia = rol !== "coordinacion";
  // F1: ficha (área y guion), cobertura del guion y hallazgos ya llevados al banco.
  type Sec = { id: string; orden: number; titulo: string; dimension: string | null };
  type Preg = { id: string; seccion_id: string; orden: number; texto: string; critica: boolean };
  const [{ data: areas }, { data: guiones }, { data: secciones }, { data: preguntas }, { data: cobertura }, { data: promovidos }] = await Promise.all([
    s.schema("core").from("area").select("id, codigo, nombre").eq("proyecto_id", p.id).order("orden").order("codigo"),
    ev.from("guion").select("id, codigo, nombre, nivel, estado").eq("proyecto_id", p.id).in("estado", ["vigente", "borrador"]).order("codigo"),
    e.guion_id ? ev.from("guion_seccion").select("id, orden, titulo, dimension").eq("guion_id", e.guion_id).order("orden") : Promise.resolve({ data: [] as Sec[] }),
    e.guion_id ? ev.from("pregunta").select("id, seccion_id, orden, texto, critica").eq("proyecto_id", p.id).order("orden") : Promise.resolve({ data: [] as Preg[] }),
    veEvidencia ? ev.from("entrevista_cobertura").select("pregunta_id, estado").eq("entrevista_id", e.id) : Promise.resolve({ data: [] as { pregunta_id: string; estado: string }[] }),
    minuta && veEvidencia ? ev.from("hallazgo").select("id, codigo, minuta_indice").eq("minuta_id", minuta.id) : Promise.resolve({ data: [] as { id: string; codigo: string; minuta_indice: number | null }[] }),
  ]);
  const secIds = ((secciones ?? []) as Sec[]).map((x) => x.id);
  const preguntasGuion = ((preguntas ?? []) as Preg[]).filter((q) => secIds.includes(q.seccion_id));
  const cobDe = new Map((cobertura ?? []).map((c) => [c.pregunta_id, c.estado]));
  const criticas = preguntasGuion.filter((q) => q.critica);
  const criticasCubiertas = criticas.filter((q) => cobDe.get(q.id) === "cubierta").length;
  const guionActual = (guiones ?? []).find((g) => g.id === e.guion_id);

  return (
    <>
      <RefrescoAuto activo={procesando} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <Link href={`/p/${p.codigo}/entrevistas`} className="text-sm text-muted">Entrevistas /</Link>
          <h2 className="font-mono text-xl text-accent">{e.codigo}</h2>
          <span className="text-sm">{e.area ?? "Área por definir"}</span>
          <span className="text-sm text-muted">{e.nivel}</span>
          <Chip tono={estado?.tono}>{estado?.label}</Chip>
        </div>
        <span className="text-xs text-muted tabular">{e.fecha ? new Date(e.fecha).toLocaleString("es-VE", { dateStyle: "full", timeStyle: "short" }) : "Sin fecha"}{e.duracion_min ? ` · ${e.duracion_min} min` : ""}</span>
      </div>

      <Aviso ok={sp.ok} error={sp.error} />

      <form action={asignarFicha} className="card grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
        <input type="hidden" name="id" value={e.id} /><input type="hidden" name="ruta" value={ruta} />
        <div className="flex flex-col gap-1.5">
          <label htmlFor="area_id" className="text-xs text-muted">Área (catálogo del proyecto)</label>
          <select id="area_id" name="area_id" defaultValue={e.area_id ?? ""} className="input">
            <option value="">{areas?.length ? "Sin área" : "Carga las áreas en la ficha del proyecto"}</option>
            {(areas ?? []).map((a) => <option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="nivel" className="text-xs text-muted">Nivel</label>
          <select id="nivel" name="nivel" defaultValue={e.nivel ?? ""} className="input">
            <option value="">Sin nivel</option>
            {Object.entries(NIVELES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="guion_id" className="text-xs text-muted">Guion</label>
          <select id="guion_id" name="guion_id" defaultValue={e.guion_id ?? ""} className="input">
            <option value="">{guiones?.length ? "Sin guion" : "Aún no hay guiones"}</option>
            {(guiones ?? []).map((g) => <option key={g.id} value={g.id}>{g.codigo} · {g.nombre}{g.estado === "borrador" ? " (borrador)" : ""}</option>)}
          </select>
        </div>
        <button className="btn-ghost" type="submit">Guardar ficha</button>
      </form>

      <div className="grid gap-4 lg:grid-cols-4">
        {[
          ["1", "Realizada", !["por_agendar", "agendada"].includes(e.estado)],
          ["2", "Transcripción válida", !!ingVigente],
          ["3", "Hablantes mapeados", ingVigente?.estado === "mapeada"],
          ["4", "Minuta revisada", ["revisada", "cerrada"].includes(e.estado)],
        ].map(([n, t, ok]) => (
          <div key={String(n)} className={`card flex items-center gap-3 p-3 ${ok ? "border-ok" : ""}`}>
            <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm font-semibold ${ok ? "bg-ok text-white" : "bg-surface-2 text-muted"}`}>{ok ? "✓" : n}</span>
            <span className="text-sm">{t}</span>
          </div>
        ))}
      </div>

      {["por_agendar", "agendada"].includes(e.estado) && (
        <Seccion titulo="1 · Después de la entrevista">
          <form action={marcarRealizada} className="card flex flex-wrap items-end gap-4 p-5">
            <input type="hidden" name="id" value={e.id} /><input type="hidden" name="ruta" value={ruta} />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="duracion_min" className="text-xs text-muted">Duración (min)</label>
              <input id="duracion_min" name="duracion_min" type="number" min={1} className="input w-28" />
            </div>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" required /> Se grabó con consentimiento y sin registrar el nombre de la persona</label>
            <button className="btn" type="submit">Marcar realizada</button>
          </form>
        </Seccion>
      )}

      {!["por_agendar", "agendada", "cancelada"].includes(e.estado) && (
        <Seccion titulo="2 · Transcripción">
          <div className="card flex flex-col gap-4 p-5">
            <p className="text-sm text-muted">Sube la transcripción tal como sale de la plataforma de grabación: el JSON de Fireflies o un archivo de texto, Word o subtítulos (.txt, .docx, .vtt, .srt) de Teams, Meet, Zoom u Otter. La plataforma la valida antes de usar IA, descarta los nombres de los hablantes y anonimiza el texto.</p>
            <CargaTranscripcion entrevistaId={e.id} proyectoId={p.id} ruta={ruta} />
            {ingVigente?.estado === "mapeada" && veEvidencia && (
              <Link href={`${ruta}/transcripcion`} className="btn self-start">Leer la transcripción y crear hallazgos</Link>
            )}
            {(ings ?? []).length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead><tr className="text-left text-muted"><th className="py-1 pr-3">Carga</th><th className="pr-3">Formato</th><th className="pr-3">Estado</th><th className="pr-3 text-right">Min</th><th className="pr-3 text-right">Palabras/min</th><th className="pr-3 text-right">Voz</th><th className="pr-3 text-right">Español</th><th>Motivos</th></tr></thead>
                  <tbody>
                    {(ings ?? []).map((i) => {
                      const v = i.validacion as { metricas?: Record<string, number>; motivos?: string[] };
                      return (
                        <tr key={i.id} className="border-t border-line align-top">
                          <td className="py-1.5 pr-3 tabular">{new Date(i.creado_en).toLocaleString("es-VE", { dateStyle: "short", timeStyle: "short" })}</td>
                          <td className="pr-3 text-muted">{FORMATOS[i.formato as string] ?? i.formato}</td>
                          <td className="pr-3"><Chip tono={i.estado === "rechazada" ? "bad" : "ok"}>{i.estado}</Chip></td>
                          <td className="pr-3 text-right tabular">{v.metricas?.duracion_min || "—"}</td>
                          <td className="pr-3 text-right tabular">{v.metricas?.palabras_por_min || "—"}</td>
                          <td className="pr-3 text-right tabular">{v.metricas?.cobertura_voz ? Math.round(v.metricas.cobertura_voz * 100) + " %" : "—"}</td>
                          <td className="pr-3 text-right tabular">{v.metricas?.r_es}</td>
                          <td className="text-muted">{(v.motivos ?? []).join(" · ") || "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </Seccion>
      )}

      {ingVigente && (
        <Seccion titulo="3 · ¿Quién es quién?">
          <form action={guardarMapa} className="card flex flex-col gap-4 p-5">
            <input type="hidden" name="ingesta_id" value={ingVigente.id} /><input type="hidden" name="entrevista_id" value={e.id} /><input type="hidden" name="ruta" value={ruta} />
            <p className="text-sm text-muted">La transcripción separa a los hablantes como S1, S2… (los nombres se descartan). Asigna el rol de cada uno según lo que dice. {nSeg ?? 0} segmentos guardados.</p>
            <div className="grid gap-3 md:grid-cols-2">
              {(ingVigente.hablantes as Hablante[]).map((h) => (
                <div key={h.etiqueta} className="rounded-lg border border-line p-3 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <b className="font-mono">{h.etiqueta}</b>
                    <span className="text-xs text-muted tabular">{h.palabras} palabras · {mmss(h.segundos)}</span>
                  </div>
                  <ul className="my-2 flex flex-col gap-1 text-xs text-muted">{h.muestra.map((m, i) => <li key={i}>«{m}»</li>)}</ul>
                  <select name={`rol_${h.etiqueta}`} defaultValue={h.rol ?? (h.palabras === Math.max(...(ingVigente.hablantes as Hablante[]).map((x) => x.palabras)) ? "E" : "C")} className="input" aria-label={`Rol de ${h.etiqueta}`}>
                    <option value="E">Persona entrevistada</option><option value="C">Consultor</option><option value="O">Otro</option>
                  </select>
                </div>
              ))}
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="nombres_extra" className="text-xs text-muted">Nombres propios que aparecen en el texto y hay que ocultar (separados por coma)</label>
              <input id="nombres_extra" name="nombres_extra" className="input" placeholder="Opcional" />
            </div>
            <div><button className="btn" type="submit">Guardar roles</button></div>
          </form>
        </Seccion>
      )}

      {ingVigente?.estado === "mapeada" && (
        <Seccion
          titulo="4 · Minuta"
          accion={
            <div className="flex flex-wrap gap-2">
              {minuta && ["borrador", "revisada"].includes(minuta.estado) && <CopiarTexto texto={minutaATexto(e.codigo, contenido)} />}
              {!procesando && (
                <form action={generarMinuta} className="flex gap-2">
                  <input type="hidden" name="entrevista_id" value={e.id} /><input type="hidden" name="ruta" value={ruta} />
                  {iaOn && <button className="btn" type="submit">{minuta ? "Volver a procesar con IA" : "Procesar transcripción con IA"}</button>}
                  <button className="btn-ghost" type="submit" name="manual" value="1">Minuta manual</button>
                </form>
              )}
            </div>
          }
        >
          {!minuta && <div className="card p-5 text-sm text-muted">Todavía no hay minuta. Pulsa «Procesar transcripción con IA» para obtener el resumen automático, o escríbela a mano.</div>}
          {procesando && <div className="card p-5 text-sm">Procesando la transcripción con IA… puede tardar uno o dos minutos. La página se actualiza sola.</div>}
          {minuta?.estado === "error" && <div className="rounded-lg bg-bad-soft p-4 text-sm text-bad"><b>No se pudo procesar.</b> {minuta.error?.includes("ANTHROPIC_API_KEY") ? "La IA todavía no está activada en la plataforma (falta la clave de la API de Anthropic)" : minuta.error}. Puedes reintentar o hacer la minuta manual.</div>}
          {minuta && ["borrador", "revisada"].includes(minuta.estado) && (
            <div className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <Chip tono={minuta.estado === "revisada" ? "ok" : "warn"}>v{minuta.version} · {minuta.estado}</Chip>
                <Chip>{minuta.origen === "ia" ? `IA · ${minuta.modelo ?? ""}` : "manual"}</Chip>
                {verif.citas && Object.entries(verif.citas).map(([k, v]) => v.total > 0 && <Chip key={k} tono={v.verificadas === v.total ? "ok" : "warn"}>{k}: {v.verificadas}/{v.total} citas verificadas</Chip>)}
                {(verif.alertas ?? []).map((a) => <Chip key={a} tono="bad">{a}</Chip>)}
              </div>

              <div className="grid gap-4 lg:grid-cols-3">
                <div className="card flex flex-col gap-3 p-5 lg:col-span-2">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Resumen</h3>
                  {minuta.origen === "manual" || !crudo.resumen ? (
                    <>
                      {oculta && (crudo.resumen || crudo.notas_equipo) && (
                        <>
                          <p className="whitespace-pre-line text-sm leading-relaxed">{contenido.resumen}</p>
                          {contenido.notas_equipo && <p className="rounded-lg bg-surface-2 p-3 text-xs"><b>Lectura del equipo:</b> {contenido.notas_equipo}</p>}
                        </>
                      )}
                      {(() => {
                        const formulario = (
                          <form action={guardarResumenManual} className="flex flex-col gap-2" key={`${minuta.id}-${minuta.version}`}>
                            <input type="hidden" name="minuta_id" value={minuta.id} /><input type="hidden" name="ruta" value={ruta} />
                            <textarea name="resumen" defaultValue={crudo.resumen ?? ""} rows={6} className="input" aria-label="Resumen" />
                            <label htmlFor="notas_equipo" className="text-xs text-muted">Lectura del equipo (interna)</label>
                            <textarea id="notas_equipo" name="notas_equipo" defaultValue={crudo.notas_equipo ?? ""} rows={3} className="input" />
                            <div><button className="btn-ghost" type="submit">Guardar</button></div>
                          </form>
                        );
                        return oculta && (crudo.resumen || crudo.notas_equipo) ? (
                          <details className="text-sm">
                            <summary className="cursor-pointer text-xs text-accent">Editar el resumen (muestra el texto original, con nombres)</summary>
                            <div className="mt-2">{formulario}</div>
                          </details>
                        ) : formulario;
                      })()}
                    </>
                  ) : (
                    <p className="whitespace-pre-line text-sm leading-relaxed">{contenido.resumen}</p>
                  )}
                </div>
                <div className="card flex flex-col gap-3 p-5">
                  <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Tono por bloque (interno)</h3>
                  {(contenido.tono ?? []).length === 0 && <p className="text-sm text-muted">—</p>}
                  {(contenido.tono ?? []).map((t, i) => (
                    <div key={i} className="text-sm">
                      <span className="mr-2 inline-block h-2.5 w-2.5 rounded-full" style={{ background: SEMAFORO[t.semaforo] }} />
                      <b>{t.bloque}</b> · {t.justificacion}
                      <Cita c={t} />
                    </div>
                  ))}
                </div>
              </div>

              {(contenido.hallazgos ?? []).length > 0 && (
                <div className="card p-5">
                  <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Hallazgos propuestos ({contenido.hallazgos!.length})</h3>
                  <div className="mb-4 flex flex-wrap gap-2">
                    {(p.config.dimensiones ?? []).map((d) => {
                      const n = contenido.hallazgos!.filter((h) => h.dimension === d).length;
                      return <Chip key={d} tono={n ? "acc" : "muted"}>{d} · {n}</Chip>;
                    })}
                  </div>
                  <ul className="flex flex-col divide-y divide-line">
                    {contenido.hallazgos!.map((h, i) => {
                      const ya = (promovidos ?? []).find((x) => x.minuta_indice === i);
                      return (
                      <li key={i} className="py-2.5 text-sm">
                        <div className="flex flex-wrap items-center gap-2">
                          {veEvidencia && (ya ? (
                            <Link href={`/p/${p.codigo}/hallazgos/${ya.id}`} className="order-last ml-auto font-mono text-xs text-accent">En el banco: {ya.codigo}</Link>
                          ) : (
                            <form action={promoverDesdeMinuta} className="order-last ml-auto">
                              <input type="hidden" name="minuta_id" value={minuta.id} /><input type="hidden" name="indice" value={i} /><input type="hidden" name="ruta" value={ruta} />
                              <button className="btn-ghost px-2 py-0.5 text-xs" type="submit">Llevar al banco</button>
                            </form>
                          ))}
                          <Chip tono="acc">{h.dimension}</Chip>
                          <Chip tono={TIPO_TONO[h.tipo]}>{h.tipo.replace("_", " ")}</Chip>
                          {h.sensible && <Chip tono="bad">sensible</Chip>}
                        </div>
                        <p className="mt-1">{h.afirmacion}</p>
                        <Cita c={h} />
                      </li>
                      );
                    })}
                  </ul>
                </div>
              )}

              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {([
                  ["Actores clave", (contenido.actores ?? []).map((a) => ({ t: a.rol, d: a.relevancia, c: a }))],
                  ["Procesos", (contenido.procesos ?? []).map((a) => ({ t: a.nombre, d: a.comentario, c: a }))],
                  ["Sistemas", (contenido.sistemas ?? []).map((a) => ({ t: a.nombre, d: a.comentario, c: a }))],
                  ["Fechas clave", (contenido.fechas ?? []).map((a) => ({ t: a.fecha_o_periodo, d: a.contexto, c: a }))],
                  ["Tensiones del negocio", (contenido.tensiones ?? []).map((a) => ({ t: a.tema, d: a.descripcion, c: a }))],
                ] as [string, { t: string; d: string; c: ConCita }[]][]).map(([titulo, items]) => (
                  <div key={titulo} className="card p-5">
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{titulo} ({items.length})</h3>
                    {items.length === 0 ? <p className="text-sm text-muted">—</p> : (
                      <ul className="flex flex-col gap-2 text-sm">{items.map((x, i) => <li key={i}><b>{x.t}</b> · {x.d}<Cita c={x.c} /></li>)}</ul>
                    )}
                  </div>
                ))}
                <div className="card p-5">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Recomendaciones y pendientes</h3>
                  <ul className="flex flex-col gap-2 text-sm">
                    {(contenido.recomendaciones ?? []).map((r, i) => <li key={i}><Chip tono={r.prioridad === "inmediata" ? "warn" : "info"}>{r.prioridad.replace("_", " ")}</Chip> {r.texto}</li>)}
                    {(contenido.pendientes ?? []).map((r, i) => <li key={`p${i}`}>• {r}</li>)}
                    {(contenido.preguntas_para_documentos ?? []).map((r, i) => <li key={`d${i}`} className="text-muted">Documentos: {r}</li>)}
                  </ul>
                </div>
              </div>

              {minuta.estado === "borrador" && (
                <form action={marcarRevisada} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                  <input type="hidden" name="minuta_id" value={minuta.id} /><input type="hidden" name="ruta" value={ruta} />
                  <span className="text-sm text-muted">Revisa que cada afirmación se sostenga en su cita antes de marcarla revisada.</span>
                  <button className="btn" type="submit">Marcar revisada</button>
                </form>
              )}
            </div>
          )}
        </Seccion>
      )}

      {guionActual && veEvidencia && !["por_agendar", "cancelada"].includes(e.estado) && (
        <Seccion titulo={`Cobertura del guion ${guionActual.codigo}`}
          accion={criticas.length > 0 ? <Chip tono={criticasCubiertas === criticas.length ? "ok" : "warn"}>Críticas cubiertas {criticasCubiertas}/{criticas.length}</Chip> : undefined}>
          <form id="cobertura" action={guardarCobertura} className="card flex flex-col divide-y divide-line">
            <input type="hidden" name="entrevista_id" value={e.id} /><input type="hidden" name="proyecto_id" value={p.id} /><input type="hidden" name="ruta" value={ruta} />
            {((secciones ?? []) as Sec[]).map((sec) => (
              <div key={sec.id} className="flex flex-col gap-2 p-4">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-semibold">{sec.orden}. {sec.titulo}</h3>
                  {sec.dimension && <Chip tono="acc">{etiquetaDimension(sec.dimension, p)}</Chip>}
                </div>
                {preguntasGuion.filter((q) => q.seccion_id === sec.id).map((q) => {
                  const v = cobDe.get(q.id) ?? "";
                  return (
                    <fieldset key={q.id} className="grid gap-2 text-sm sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center">
                      <legend className="sr-only">{q.texto}</legend>
                      <span>{q.critica && <Chip tono="bad">Crítica</Chip>} {q.texto}</span>
                      <span className="flex gap-1">
                        {([["cubierta", "Sí"], ["parcial", "Parcial"], ["no_cubierta", "No"]] as const).map(([k, l]) => (
                          <label key={k} className="flex cursor-pointer items-center gap-1 rounded-md border border-line px-2 py-1 text-xs has-[:checked]:border-accent has-[:checked]:bg-accent-soft has-[:checked]:font-semibold">
                            <input type="radio" name={`cob_${q.id}`} value={k} defaultChecked={v === k} className="sr-only" />{l}
                          </label>
                        ))}
                      </span>
                    </fieldset>
                  );
                })}
              </div>
            ))}
            {!preguntasGuion.length && <p className="p-4 text-sm text-muted">El guion todavía no tiene preguntas.</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 p-4">
              <span className="text-xs text-muted">Marca qué se cubrió en la conversación. Las críticas sin cubrir pasan a la próxima entrevista del mismo nivel.</span>
              <button className="btn" type="submit">Guardar cobertura</button>
            </div>
          </form>
        </Seccion>
      )}
    </>
  );
}
