import Link from "next/link";
import { notFound } from "next/navigation";
import { Aviso } from "@/components/Aviso";
import { Chip, Seccion } from "@/components/ui";
import { mascaraDe } from "@/lib/nombres";
import { supa } from "@/lib/supabase/server";
import { ESTADOS_HALLAZGO, IMPACTOS, TIPOS_HALLAZGO, dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { catalogosEvidencia, type HallazgoFila } from "@/lib/evidencia";
import { mmss } from "@/lib/ingesta";
import { fechaHora } from "@/lib/usuarios";
import { agregarFuente, cambiarEstadoHallazgo, editarHallazgo, eliminarFuente } from "../actions";
import { FuenteCampos } from "../FuenteCampos";

export default async function Hallazgo({ params, searchParams }: PageProps<"/p/[codigo]/hallazgos/[hallazgo]">) {
  const { codigo, hallazgo: id } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const mascara = await mascaraDe(p);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") notFound();
  const esPm = rol === "socio_admin" || rol === "pm";
  const s = await supa();
  const { data } = await s.schema("evidencia").from("hallazgo")
    .select("id, codigo, titulo, enunciado, dimension, tipo, area_id, impacto, estado, sensible, origen, creado_en, validado_en, fusionado_en_id, motivo_descarte, minuta_id")
    .eq("id", id).eq("proyecto_id", p.id).maybeSingle();
  if (!data) notFound();
  const h = data as HallazgoFila;
  const [{ data: fuentes }, { data: hpg }, cat, { data: destino }] = await Promise.all([
    s.schema("evidencia").from("hallazgo_fuente").select("id, tipo, entrevista_id, segmento_id, t_inicio_s, documento_id, pagina, ubicacion, cita_textual, cita_verificada, creado_en").eq("hallazgo_id", h.id).order("creado_en"),
    s.schema("evidencia").from("hallazgo_pregunta").select("pregunta_guia_id").eq("hallazgo_id", h.id),
    catalogosEvidencia(p.id),
    h.fusionado_en_id ? s.schema("evidencia").from("hallazgo").select("id, codigo, titulo").eq("id", h.fusionado_en_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const segIds = (fuentes ?? []).map((f) => f.segmento_id).filter(Boolean) as number[];
  const { data: segs } = segIds.length ? await s.schema("evidencia").from("segmento").select("id, hablante, texto").in("id", segIds) : { data: [] };
  const entDe = new Map(cat.entrevistas.map((e) => [e.id, e]));
  const docDe = new Map(cat.documentos.map((d) => [d.id, d]));
  const pgMarcadas = new Set((hpg ?? []).map((x) => x.pregunta_guia_id));
  const ruta = `/p/${p.codigo}/hallazgos/${h.id}`;
  const dims = dimensionesDe(p);
  const vivo = h.estado === "propuesto" || h.estado === "validado";

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href={`/p/${p.codigo}/hallazgos`} className="text-xs text-muted">Hallazgos /</Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-accent">{h.codigo}</span>
          <Chip tono={ESTADOS_HALLAZGO[h.estado]?.tono}>{ESTADOS_HALLAZGO[h.estado]?.label}</Chip>
          {h.origen === "ia" && <Chip tono="info">Propuesto por la IA</Chip>}
          {h.sensible && <Chip tono="bad">Sensible</Chip>}
        </div>
        <h2 className="font-display text-xl font-semibold">{mascara(h.titulo)}</h2>
        <p className="text-xs text-muted">
          Creado {fechaHora(h.creado_en)}{h.validado_en ? ` · validado ${fechaHora(h.validado_en)}` : ""}
          {h.estado === "descartado" && h.motivo_descarte ? ` · descartado: ${h.motivo_descarte}` : ""}
        </p>
        {destino && <p className="text-sm">Fusionado en <Link className="text-accent" href={`/p/${p.codigo}/hallazgos/${destino.id}`}>{destino.codigo} · {destino.titulo}</Link></p>}
      </div>
      <Aviso ok={sp.ok} error={sp.error} />

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-6">
          <Seccion titulo={`Citas y fuentes (${fuentes?.length ?? 0})`}>
            <div className="flex flex-col gap-3">
              {(fuentes ?? []).map((f) => {
                const seg = (segs ?? []).find((x) => x.id === f.segmento_id);
                const e = f.entrevista_id ? entDe.get(f.entrevista_id) : null;
                return (
                  <div key={f.id} className="card flex flex-col gap-2 p-4">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      {f.tipo === "entrevista" ? (
                        <>
                          <Link href={`/p/${p.codigo}/entrevistas/${e?.codigo ?? ""}`} className="font-mono text-accent">{e?.codigo ?? "Entrevista"}</Link>
                          <span className="font-mono text-muted">{mmss(f.t_inicio_s ?? 0)}</span>
                          <Chip tono={f.cita_verificada ? "ok" : "warn"}>{f.cita_verificada ? "Verificada" : "No aparece tal cual"}</Chip>
                        </>
                      ) : (
                        <>
                          <span className="font-medium">{f.documento_id ? docDe.get(f.documento_id)?.titulo : "Documento"}</span>
                          <span className="text-muted">{f.pagina ? `pág. ${f.pagina}` : f.ubicacion}</span>
                          <Chip>Documento</Chip>
                        </>
                      )}
                    </div>
                    <blockquote className="border-l-2 border-accent pl-3 text-sm">«{mascara(f.cita_textual)}»</blockquote>
                    {seg && !f.cita_verificada && (
                      <p className="rounded-md bg-surface-2 p-2 text-xs text-muted"><span className="font-mono">{seg.hablante}:</span> {mascara(seg.texto)}</p>
                    )}
                    {(fuentes?.length ?? 0) > 1 && (
                      <form action={eliminarFuente} className="self-end">
                        <input type="hidden" name="ruta" value={ruta} />
                        <input type="hidden" name="id" value={f.id} />
                        <button className="text-xs text-bad" type="submit">Quitar cita</button>
                      </form>
                    )}
                  </div>
                );
              })}
              {vivo && (
                <form action={agregarFuente} className="card flex flex-col gap-3 p-4">
                  <input type="hidden" name="ruta" value={ruta} />
                  <input type="hidden" name="hallazgo_id" value={h.id} />
                  <input type="hidden" name="proyecto_id" value={p.id} />
                  <FuenteCampos entrevistas={cat.entrevistas.map((e) => ({ id: e.id, codigo: e.codigo, area: e.area }))} documentos={cat.documentos} />
                  <button className="btn-ghost self-start" type="submit">Agregar cita</button>
                </form>
              )}
            </div>
            <p className="text-xs text-muted">Un hallazgo sostenido por varias entrevistas pesa más en el informe. Las citas siempre se atribuyen por código, nunca por nombre.</p>
          </Seccion>
        </div>

        <div className="flex flex-col gap-6">
          {esPm && (
            <Seccion titulo="Decisión de la PM">
              <div className="card flex flex-col gap-3 p-4">
                <form action={cambiarEstadoHallazgo} className="flex flex-wrap gap-2">
                  <input type="hidden" name="ruta" value={ruta} />
                  <input type="hidden" name="id" value={h.id} />
                  {h.estado !== "validado" && h.estado !== "fusionado" && <button name="estado" value="validado" className="btn" type="submit">Validar</button>}
                  {h.estado !== "propuesto" && <button name="estado" value="propuesto" className="btn-ghost" type="submit">Volver a propuesto</button>}
                </form>
                {vivo && (
                  <>
                    <form action={cambiarEstadoHallazgo} className="flex gap-2">
                      <input type="hidden" name="ruta" value={ruta} />
                      <input type="hidden" name="id" value={h.id} />
                      <input type="hidden" name="estado" value="descartado" />
                      <input name="motivo" required minLength={5} className="input" placeholder="Motivo del descarte" aria-label="Motivo del descarte" />
                      <button className="btn-ghost shrink-0 text-bad" type="submit">Descartar</button>
                    </form>
                    <form action={cambiarEstadoHallazgo} className="flex gap-2">
                      <input type="hidden" name="ruta" value={ruta} />
                      <input type="hidden" name="id" value={h.id} />
                      <input type="hidden" name="estado" value="fusionado" />
                      <input name="destino" required className="input font-mono uppercase" placeholder={`${p.codigo}-H-001`} aria-label="Código del hallazgo destino" />
                      <button className="btn-ghost shrink-0" type="submit">Fusionar en</button>
                    </form>
                    <p className="text-xs text-muted">Fusionar copia las citas al hallazgo destino; nada se borra.</p>
                  </>
                )}
              </div>
            </Seccion>
          )}

          <Seccion titulo="Datos">
            <form action={editarHallazgo} className="card flex flex-col gap-3 p-4">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="id" value={h.id} />
              <input name="titulo" defaultValue={h.titulo} required minLength={5} maxLength={200} className="input" aria-label="Título" />
              <textarea name="enunciado" defaultValue={h.enunciado} rows={5} maxLength={2000} className="input" aria-label="Enunciado" />
              <div className="grid grid-cols-2 gap-2">
                <select name="dimension" defaultValue={h.dimension} className="input" aria-label="Dimensión">
                  {dims.map((d) => <option key={d} value={d}>{etiquetaDimension(d, p)}</option>)}
                </select>
                <select name="tipo" defaultValue={h.tipo} className="input" aria-label="Tipo">
                  {Object.entries(TIPOS_HALLAZGO).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                </select>
                <select name="area_id" defaultValue={h.area_id ?? ""} className="input" aria-label="Área">
                  <option value="">Sin área</option>
                  {cat.areas.map((a) => <option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}
                </select>
                <select name="impacto" defaultValue={h.impacto ?? ""} className="input" aria-label="Impacto">
                  <option value="">Impacto sin definir</option>
                  {Object.entries(IMPACTOS).map(([k, v]) => <option key={k} value={k}>Impacto {v.label.toLowerCase()}</option>)}
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sensible" defaultChecked={h.sensible} /> Sensible</label>
              <fieldset className="flex flex-col gap-1.5 text-sm">
                <legend className="mb-1 font-medium">Preguntas guía que responde</legend>
                {cat.preguntas.length ? cat.preguntas.map((q) => (
                  <label key={q.id} className="flex items-start gap-2">
                    <input type="checkbox" name="preguntas" value={q.id} defaultChecked={pgMarcadas.has(q.id)} className="mt-1" />
                    <span><span className="font-mono text-xs text-accent">{q.codigo}</span> {q.texto}</span>
                  </label>
                )) : <span className="text-xs text-muted">Aún no hay preguntas guía cargadas en el proyecto.</span>}
              </fieldset>
              <button className="btn self-start" type="submit">Guardar</button>
            </form>
          </Seccion>
        </div>
      </div>
    </>
  );
}
