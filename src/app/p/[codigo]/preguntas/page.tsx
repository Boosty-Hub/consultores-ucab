import Link from "next/link";
import { Modal } from "@/components/Modal";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { calor } from "@/lib/evidencia";
import { agregarPreguntasGuia, editarPreguntaGuia } from "./actions";

type PG = { id: string; codigo: string; texto: string; origen: string; estado: string; orden: number };

/** Estado de respaldo de una pregunta guía según los hallazgos vinculados. */
function respaldo(validados: number, propuestos: number) {
  if (validados >= 2) return { label: "Sostenida", tono: "ok" };
  if (validados === 1) return { label: "Un solo hallazgo validado", tono: "warn" };
  if (propuestos > 0) return { label: "Solo propuestos", tono: "info" };
  return { label: "Sin evidencia", tono: "bad" };
}

export default async function PreguntasGuia({ params, searchParams }: PageProps<"/p/[codigo]/preguntas">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const esPm = rol === "socio_admin" || rol === "pm";
  const veEvidencia = rol !== "coordinacion";
  const s = await supa();
  const [{ data: pgs }, { data: vinculos }, { data: hallazgos }] = await Promise.all([
    s.schema("entregables").from("pregunta_guia").select("id, codigo, texto, origen, estado, orden").eq("proyecto_id", p.id).order("orden"),
    s.schema("evidencia").from("hallazgo_pregunta").select("hallazgo_id, pregunta_guia_id").eq("proyecto_id", p.id),
    s.schema("evidencia").from("hallazgo").select("id, dimension, estado").eq("proyecto_id", p.id).in("estado", ["propuesto", "validado"]),
  ]);
  const P = (pgs ?? []) as PG[];
  const activas = P.filter((q) => q.estado === "activa");
  const dims = dimensionesDe(p);
  const hDe = new Map((hallazgos ?? []).map((h) => [h.id, h]));
  const deLa = (pgId: string) => (vinculos ?? []).filter((v) => v.pregunta_guia_id === pgId).map((v) => hDe.get(v.hallazgo_id)).filter(Boolean) as { id: string; dimension: string; estado: string }[];
  const max = Math.max(1, ...activas.flatMap((q) => dims.map((d) => deLa(q.id).filter((h) => h.dimension === d).length)));
  const conteo = activas.map((q) => {
    const hs = deLa(q.id);
    return { q, val: hs.filter((h) => h.estado === "validado").length, prop: hs.filter((h) => h.estado === "propuesto").length };
  });
  const ruta = `/p/${p.codigo}/preguntas`;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">Preguntas guía</h2>
        {esPm && (
          <Modal boton="Agregar preguntas guía" titulo="Agregar preguntas guía">
            <form action={agregarPreguntasGuia} className="flex flex-col gap-3">
              <input type="hidden" name="ruta" value={ruta} />
              <input type="hidden" name="proyecto_id" value={p.id} />
              <textarea name="preguntas" rows={8} required className="input text-sm" aria-label="Preguntas guía, una por línea"
                placeholder={"Una por línea. Ejemplo:\n¿La estructura actual responde a la estrategia vigente?\n¿Dónde se duplican funciones entre áreas?"} />
              <select name="origen" className="input" defaultValue="cliente" aria-label="Origen">
                <option value="cliente">Planteadas por el cliente</option>
                <option value="equipo">Planteadas por el equipo</option>
              </select>
              <button className="btn self-start" type="submit">Agregar</button>
              <p className="text-xs text-muted">Los códigos PG-01, PG-02… se asignan solos y no cambian. Una pregunta retirada se conserva para el historial.</p>
            </form>
          </Modal>
        )}
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi valor={activas.length} etiqueta="Preguntas guía activas" nota={`${activas.filter((q) => q.origen === "cliente").length} del cliente`} />
        <Kpi valor={conteo.filter((c) => c.val >= 2).length} etiqueta="Sostenidas (≥2 validados)" />
        <Kpi valor={conteo.filter((c) => c.val === 1 || (c.val === 0 && c.prop > 0)).length} etiqueta="Con evidencia débil" />
        <Kpi valor={conteo.filter((c) => c.val === 0 && c.prop === 0).length} etiqueta="Sin evidencia" nota="Prioridad para próximas entrevistas" />
      </div>

      {activas.length > 0 && veEvidencia && (
        <Seccion titulo="Matriz de cobertura · pregunta guía × dimensión">
          <div className="card overflow-x-auto p-4">
            <table className="w-full min-w-[640px] border-separate border-spacing-1 text-sm">
              <thead>
                <tr>
                  <th className="text-left text-xs font-medium text-muted">Pregunta guía</th>
                  {dims.map((d) => <th key={d} className="w-20 text-center text-xs font-medium text-muted">{etiquetaDimension(d, p)}</th>)}
                  <th className="w-44 text-left text-xs font-medium text-muted">Respaldo</th>
                </tr>
              </thead>
              <tbody>
                {conteo.map(({ q, val, prop }) => {
                  const r = respaldo(val, prop);
                  return (
                    <tr key={q.id}>
                      <td className="pr-2"><span className="font-mono text-xs text-accent">{q.codigo}</span> <span className="line-clamp-2">{q.texto}</span></td>
                      {dims.map((d) => {
                        const n = deLa(q.id).filter((h) => h.dimension === d).length;
                        return <td key={d} className="h-9 rounded-md text-center font-semibold tabular" style={{ background: calor(n / max), outline: n ? "none" : "1px dashed var(--line)" }}>{n || ""}</td>;
                      })}
                      <td><Chip tono={r.tono}>{r.label}</Chip> <span className="text-xs text-muted tabular">{val}✓ {prop}·</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="mt-2 text-xs text-muted">Cada celda cuenta hallazgos vivos vinculados a la pregunta en esa dimensión. ✓ validados · propuestos. Vincula hallazgos desde su ficha en <Link className="text-accent" href={`/p/${p.codigo}/hallazgos`}>Hallazgos</Link>.</p>
          </div>
        </Seccion>
      )}

      <div className="flex flex-col gap-6">
        <Seccion titulo="Preguntas guía del informe">
          <div className="card divide-y divide-line">
            {P.map((q) => (
              <div key={q.id} className={`flex flex-col gap-2 px-4 py-3 ${q.estado === "retirada" ? "opacity-60" : ""}`}>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-xs text-accent">{q.codigo}</span>
                  <Chip tono={q.origen === "cliente" ? "acc" : "muted"}>{q.origen === "cliente" ? "Del cliente" : "Del equipo"}</Chip>
                  {q.estado === "retirada" && <Chip>Retirada</Chip>}
                </div>
                {esPm ? (
                  <form action={editarPreguntaGuia} className="flex flex-col gap-2 sm:flex-row">
                    <input type="hidden" name="ruta" value={ruta} />
                    <input type="hidden" name="id" value={q.id} />
                    <textarea name="texto" defaultValue={q.texto} rows={2} className="input flex-1" aria-label={`Texto de ${q.codigo}`} />
                    <div className="flex shrink-0 gap-2 sm:flex-col">
                      <select name="origen" defaultValue={q.origen} className="input py-1 text-xs" aria-label="Origen">
                        <option value="equipo">Del equipo</option>
                        <option value="cliente">Del cliente</option>
                      </select>
                      <button className="btn-ghost justify-center py-1 text-xs" type="submit">Guardar</button>
                      <button name="accion" value={q.estado === "activa" ? "retirar" : "activar"} className="btn-ghost justify-center py-1 text-xs" type="submit">
                        {q.estado === "activa" ? "Retirar" : "Reactivar"}
                      </button>
                    </div>
                  </form>
                ) : <p className="text-sm">{q.texto}</p>}
              </div>
            ))}
            {!P.length && <div className="p-6 text-sm text-muted">Todavía no hay preguntas guía. Son las preguntas que el informe debe responder; ordenan las secciones y la cobertura de la evidencia.</div>}
          </div>
        </Seccion>

      </div>
    </>
  );
}
