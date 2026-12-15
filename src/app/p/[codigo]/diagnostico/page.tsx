import Link from "next/link";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { FlujoDiagnostico } from "@/components/FlujoDiagnostico";
import { mascaraDe } from "@/lib/nombres";
import { supa } from "@/lib/supabase/server";
import { efectivo, filtrosDe } from "@/lib/filtros";
import { IMPACTOS, TIPOS_HALLAZGO, dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { calor, catalogosEvidencia } from "@/lib/evidencia";
import { mmss } from "@/lib/ingesta";
import { COLORES_CLAROS, COLORES_OSCUROS } from "@/lib/organigrama";
import { flujo, tensiones, type EntrevistaDx, type FuenteDx, type HallazgoDx } from "@/lib/diagnostico";

const TOPE_RANKING = 15;

export default async function Diagnostico({ params, searchParams }: PageProps<"/p/[codigo]/diagnostico">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") {
    return <div className="card p-6 text-sm text-muted">El diagnóstico se arma con citas de entrevistas: tu rol (coordinación) no tiene acceso.</div>;
  }
  const mascara = await mascaraDe(p);
  const g = await filtrosDe(p.codigo);
  const f = {
    dimension: efectivo(sp.dimension, g.dim) ?? "",
    area: efectivo(sp.area, g.area) ?? "",
    estado: sp.estado === "validado" ? "validado" : "vivos",
    agrupar: sp.agrupar === "area" ? "area" as const : "entrevista" as const,
  };
  const s = await supa();
  const [{ data: todos }, { data: fuentes }, cat] = await Promise.all([
    s.schema("evidencia").from("hallazgo").select("id, codigo, titulo, dimension, tipo, area_id, impacto, estado").eq("proyecto_id", p.id).in("estado", ["propuesto", "validado"]).order("numero"),
    s.schema("evidencia").from("hallazgo_fuente").select("hallazgo_id, tipo, entrevista_id, documento_id, t_inicio_s, cita_verificada").eq("proyecto_id", p.id),
    catalogosEvidencia(p.id),
  ]);
  const dims = dimensionesDe(p);
  const H: HallazgoDx[] = ((todos ?? []) as HallazgoDx[])
    .filter((h) => (f.estado === "vivos" || h.estado === "validado") && (!f.dimension || h.dimension === f.dimension) && (!f.area || (f.area === "sin" ? !h.area_id : h.area_id === f.area)))
    .map((h) => ({ ...h, titulo: mascara(h.titulo) }));
  const ids = new Set(H.map((h) => h.id));
  const F = ((fuentes ?? []) as FuenteDx[]).filter((x) => ids.has(x.hallazgo_id));
  const entDe = new Map<string, EntrevistaDx>(cat.entrevistas.map((e) => [e.id, { id: e.id, codigo: e.codigo, area_id: e.area_id, area: e.area }]));
  const areaDe = new Map(cat.areas.map((a) => [a.id, a]));
  const peso = (h: HallazgoDx) => IMPACTOS[h.impacto ?? ""]?.peso ?? 1;

  const fl = flujo({
    hallazgos: H, fuentes: F, entrevistas: entDe, areas: areaDe, dims, etiquetaDim: (d) => etiquetaDimension(d, p), tipos: TIPOS_HALLAZGO,
    agrupar: f.agrupar, colores: COLORES_CLAROS.series, otro: COLORES_CLAROS.otro,
  });
  const oscuros = Object.fromEntries(dims.map((d, i) => [d, COLORES_OSCUROS.series[i] ?? COLORES_OSCUROS.otro]));
  const ranking = tensiones(H, F, entDe, peso);
  const maxFuentes = Math.max(1, ...ranking.map((t) => t.entrevistas + t.documentos));

  // Mapa de citas: filas = hallazgos ordenados por fuerza (las fortalezas al final), columnas = entrevistas del proyecto + documentos.
  const orden = [...ranking.map((t) => t.h), ...H.filter((h) => h.tipo === "fortaleza")];
  const columnas = cat.entrevistas.filter((e) => e.serie === "E" || F.some((x) => x.entrevista_id === e.id));
  const citasDe = (hid: string, eid: string | null) => F.filter((x) => x.hallazgo_id === hid && (eid ? x.entrevista_id === eid : !!x.documento_id));
  const maxCelda = Math.max(1, ...orden.flatMap((h) => [...columnas.map((e) => citasDe(h.id, e.id).length), citasDe(h.id, null).length]));
  const aporte = (eid: string | null) => new Set(F.filter((x) => (eid ? x.entrevista_id === eid : !!x.documento_id)).map((x) => x.hallazgo_id)).size;
  const sinAporte = columnas.filter((e) => aporte(e.id) === 0);

  const base = `/p/${p.codigo}`;
  const ruta = `${base}/diagnostico`;
  const qs = (cambios: Record<string, string>) => {
    const v = { estado: f.estado === "vivos" ? "" : f.estado, agrupar: f.agrupar === "entrevista" ? "" : f.agrupar, dimension: typeof sp.dimension === "string" ? sp.dimension : "", area: typeof sp.area === "string" ? sp.area : "", ...cambios };
    const u = new URLSearchParams(Object.entries(v).filter(([, x]) => x) as [string, string][]);
    return `${ruta}${u.size ? `?${u}` : ""}`;
  };
  const filtroActivo = f.dimension || f.area;
  const chip = (activo: boolean, href: string, texto: string) => (
    <Link href={href} className={`rounded-full border px-3 py-1 text-xs ${activo ? "border-accent bg-accent-soft font-semibold text-accent" : "border-line text-muted hover:text-fg"}`}>{texto}</Link>
  );

  return (
    <>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex max-w-3xl flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Diagnóstico visual</h2>
          <p className="text-sm text-muted">
            De dónde sale la evidencia, qué tensiones se repiten y qué entrevista sostiene cada hallazgo. El mapa de calor por área y dimensión está en{" "}
            <Link href={`${base}/hallazgos`} className="text-accent">Hallazgos</Link>.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {chip(f.estado === "vivos", qs({ estado: "" }), "Propuestos y validados")}
          {chip(f.estado === "validado", qs({ estado: "validado" }), "Solo validados")}
        </div>
      </div>
      {filtroActivo && (
        <p className="-mt-3 text-xs text-muted">
          Filtrado por {[f.dimension && etiquetaDimension(f.dimension, p), f.area && (f.area === "sin" ? "sin área" : areaDe.get(f.area)?.codigo)].filter(Boolean).join(" · ")}.{" "}
          <Link href={qs({ dimension: "", area: "" })} className="text-accent">Quitar filtro</Link>
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi valor={H.length} etiqueta={f.estado === "validado" ? "Hallazgos validados" : "Hallazgos en la vista"} nota={`${H.filter((h) => h.estado === "validado").length} validados`} />
        <Kpi valor={F.length} etiqueta="Citas que los sostienen" nota={F.length ? `${Math.round((F.filter((x) => x.cita_verificada).length / F.length) * 100)} % verificadas` : undefined} />
        <Kpi valor={`${columnas.length - sinAporte.length} de ${columnas.length}`} etiqueta="Entrevistas que aportan" nota={sinAporte.length ? `Sin citas: ${sinAporte.map((e) => e.codigo).join(", ")}` : undefined} />
        <Kpi valor={ranking.filter((t) => t.entrevistas + t.documentos < 2).length} etiqueta="Tensiones con una sola fuente" nota="Piden otra evidencia antes del informe" />
      </div>

      {!H.length ? (
        <div className="card p-6 text-sm text-muted">
          {f.estado === "validado" ? "Todavía no hay hallazgos validados en esta vista." : "Todavía no hay hallazgos en esta vista."} Los visuales se arman solos a medida que el banco crece:
          créalos desde el <Link href={`${base}/hallazgos?nuevo=1`} className="text-accent">banco</Link> o desde la transcripción de una entrevista.
        </div>
      ) : (
        <>
          <Seccion titulo="Flujo de la evidencia · fuente → dimensión → tipo" accion={
            <div className="flex gap-2">
              {chip(f.agrupar === "entrevista", qs({ agrupar: "" }), "Por entrevista")}
              {chip(f.agrupar === "area", qs({ agrupar: "area" }), "Por área")}
            </div>
          }>
            <FlujoDiagnostico flujo={fl} coloresOscuros={oscuros} />
          </Seccion>

          <Seccion titulo="Tensiones recurrentes">
            <div className="card flex flex-col gap-1 p-4">
              <div className="mb-2 flex flex-wrap items-center gap-4 text-xs text-muted">
                <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "var(--serie-1)" }} /> Entrevistas</span>
                <span className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: "var(--serie-2)" }} /> Documentos</span>
                <span>Ordenadas por fuentes distintas que las sostienen; luego por áreas e impacto. Sin fortalezas.</span>
              </div>
              {ranking.slice(0, TOPE_RANKING).map((t, i) => (
                <Link key={t.h.id} href={`${base}/hallazgos/${t.h.id}`} className="group relative grid grid-cols-[1.5rem_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-md px-2 py-1.5 hover:bg-surface-2 md:grid-cols-[1.5rem_minmax(0,1.3fr)_minmax(0,1fr)_12rem]">
                  <span className="text-right font-mono text-xs text-muted">{i + 1}</span>
                  <span className="min-w-0 truncate text-sm"><span className="font-mono text-xs text-accent">{t.h.codigo}</span> {t.h.titulo}</span>
                  <span className="col-start-2 flex h-3.5 items-center gap-[2px] md:col-start-auto" aria-label={`${t.entrevistas} entrevistas y ${t.documentos} documentos`}>
                    {t.entrevistas > 0 && <span className="h-full rounded-l-[3px]" style={{ width: `${(t.entrevistas / maxFuentes) * 100}%`, background: "var(--serie-1)", borderTopRightRadius: t.documentos ? 0 : 3, borderBottomRightRadius: t.documentos ? 0 : 3 }} />}
                    {t.documentos > 0 && <span className="h-full rounded-r-[3px]" style={{ width: `${(t.documentos / maxFuentes) * 100}%`, background: "var(--serie-2)", borderTopLeftRadius: t.entrevistas ? 0 : 3, borderBottomLeftRadius: t.entrevistas ? 0 : 3 }} />}
                    <span className="ml-1.5 text-xs tabular text-muted">{t.entrevistas + t.documentos}</span>
                  </span>
                  <span className="col-start-2 flex items-center gap-1.5 whitespace-nowrap md:col-start-auto">
                    <Chip tono={TIPOS_HALLAZGO[t.h.tipo]?.tono}>{TIPOS_HALLAZGO[t.h.tipo]?.label ?? t.h.tipo}</Chip>
                    <span className="text-xs text-muted">{t.areas} área(s)</span>
                  </span>
                  <span role="tooltip" className="pointer-events-none absolute left-10 top-full z-10 hidden rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-md group-hover:block">
                    {t.entrevistas} entrevista(s) · {t.documentos} documento(s) · {t.citas} cita(s) · {t.areas} área(s) · {etiquetaDimension(t.h.dimension, p)}{t.h.impacto ? ` · impacto ${IMPACTOS[t.h.impacto]?.label.toLowerCase()}` : ""} · {t.h.estado}
                  </span>
                </Link>
              ))}
              {!ranking.length && <p className="text-sm text-muted">Solo hay fortalezas en esta vista.</p>}
              {ranking.length > TOPE_RANKING && <p className="pt-1 text-xs text-muted">Y {ranking.length - TOPE_RANKING} más en el banco.</p>}
            </div>
          </Seccion>

          <Seccion titulo="Mapa de citas · hallazgo × entrevista">
            <div className="card overflow-x-auto p-4">
              <table className="w-full min-w-[560px] border-separate border-spacing-1 text-sm">
                <thead>
                  <tr>
                    <th className="sticky left-0 z-[1] bg-surface text-left text-xs font-medium text-muted">Hallazgo</th>
                    {columnas.map((e) => <th key={e.id} className="w-12 font-mono text-[11px] font-medium text-muted" title={e.area ?? undefined}>{e.codigo.replace(`${p.codigo}-`, "")}</th>)}
                    <th className="w-12 text-[11px] font-medium text-muted">Docs</th>
                  </tr>
                </thead>
                <tbody>
                  {orden.map((h) => (
                    <tr key={h.id}>
                      <td className="sticky left-0 z-[1] max-w-44 truncate bg-surface pr-2 text-xs sm:max-w-72"><Link href={`${base}/hallazgos/${h.id}`} className="hover:text-accent"><span className="font-mono text-accent">{h.codigo}</span> {h.titulo}</Link></td>
                      {[...columnas.map((e) => ({ id: e.id as string | null, cod: e.codigo })), { id: null, cod: "Documentos" }].map((c) => {
                        const cs = citasDe(h.id, c.id);
                        const minutos = cs.filter((x) => x.t_inicio_s != null).map((x) => mmss(x.t_inicio_s!));
                        return (
                          <td key={c.id ?? "doc"} className="group relative h-8 rounded-md text-center text-xs font-semibold tabular" style={{ background: cs.length ? calor(cs.length / maxCelda) : "var(--surface-2)", color: cs.length / maxCelda > 0.55 ? "#fff" : undefined }}>
                            {cs.length ? <Link href={`${base}/hallazgos/${h.id}`} className="flex h-full items-center justify-center" aria-label={`${h.codigo} en ${c.cod}: ${cs.length} cita(s)`}>{cs.length}</Link> : null}
                            {cs.length > 0 && (
                              <span role="tooltip" className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-md border border-line bg-surface px-2 py-1 text-xs font-normal text-fg shadow-md group-hover:block">
                                {h.codigo} · {c.cod}: {cs.length} cita(s){minutos.length ? ` (${minutos.join(", ")})` : ""}
                              </span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                  <tr>
                    <td className="pt-1 text-right text-xs text-muted">Hallazgos que sostiene</td>
                    {[...columnas.map((e) => e.id as string | null), null].map((c) => {
                      const n = aporte(c);
                      return <td key={c ?? "doc"} className={`pt-1 text-center text-xs tabular ${n ? "text-muted" : "font-semibold text-warn"}`}>{n}</td>;
                    })}
                  </tr>
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted">Intensidad = número de citas. Una columna en cero es una entrevista que todavía no sostiene ningún hallazgo. Cada celda abre el hallazgo con sus citas.</p>
            </div>
          </Seccion>
        </>
      )}
    </>
  );
}
