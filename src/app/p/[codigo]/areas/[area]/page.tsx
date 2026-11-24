import Link from "next/link";
import { notFound } from "next/navigation";
import { BarraApilada, Chip, Seccion } from "@/components/ui";
import { Fuerza, Medidor } from "@/components/datos";
import { supa } from "@/lib/supabase/server";
import { ESTADOS_ENTREVISTA, ESTADOS_HALLAZGO, NIVELES, diaCaracas, dimensionesDe, etiquetaDimension, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { NIVEL_EVIDENCIA, resumenAreas } from "@/lib/areas";
import { mmss } from "@/lib/ingesta";

export default async function Area({ params }: PageProps<"/p/[codigo]/areas/[area]">) {
  const { codigo, area: codArea } = await params;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const veEvidencia = rol !== "coordinacion";
  const esPm = rol === "socio_admin" || rol === "pm";
  const resumen = (await resumenAreas(p.id, veEvidencia)).find((a) => a.codigo === codArea.toUpperCase());
  if (!resumen) notFound();
  const base = `/p/${p.codigo}`;
  const s = await supa();
  const ev = s.schema("evidencia");
  const [{ data: ents }, hall, { data: cob }, { data: crit }] = await Promise.all([
    ev.from("entrevista").select("id, codigo, serie, nivel, estado, fecha, guion_id").eq("proyecto_id", p.id).eq("area_id", resumen.id).neq("estado", "cancelada").order("codigo"),
    veEvidencia ? ev.from("hallazgo").select("id, codigo, titulo, dimension, estado, impacto, origen").eq("proyecto_id", p.id).eq("area_id", resumen.id).in("estado", ["propuesto", "validado"]).order("numero", { ascending: false }) : Promise.resolve({ data: [] as { id: string; codigo: string; titulo: string; dimension: string; estado: string; impacto: string | null; origen: string }[] }),
    ev.from("entrevista_cobertura").select("entrevista_id, pregunta_id, estado").eq("proyecto_id", p.id),
    ev.from("pregunta").select("id, guion_seccion:seccion_id(guion_id)").eq("proyecto_id", p.id).eq("critica", true),
  ]);
  const H = hall.data ?? [];
  const ids = H.map((h) => h.id);
  const { data: fuentes } = ids.length
    ? await ev.from("hallazgo_fuente").select("hallazgo_id, entrevista_id, documento_id, t_inicio_s, pagina, ubicacion, cita_textual, cita_verificada").in("hallazgo_id", ids)
    : { data: [] as { hallazgo_id: string; entrevista_id: string | null; documento_id: string | null; t_inicio_s: number | null; pagina: number | null; ubicacion: string | null; cita_textual: string; cita_verificada: boolean }[] };
  const docIds = [...new Set((fuentes ?? []).map((f) => f.documento_id).filter(Boolean))] as string[];
  const entIds = [...new Set((fuentes ?? []).map((f) => f.entrevista_id).filter(Boolean))] as string[];
  const [{ data: docs }, { data: entsCitadas }] = await Promise.all([
    docIds.length ? ev.from("documento").select("id, titulo").in("id", docIds) : Promise.resolve({ data: [] as { id: string; titulo: string }[] }),
    entIds.length ? ev.from("entrevista").select("id, codigo, nivel").in("id", entIds) : Promise.resolve({ data: [] as { id: string; codigo: string; nivel: string | null }[] }),
  ]);
  const entDe = new Map((entsCitadas ?? []).map((e) => [e.id, e]));
  const docDe = new Map((docs ?? []).map((d) => [d.id, d]));
  const dims = dimensionesDe(p);
  const E = ents ?? [];
  const realizadas = E.filter((e) => !["por_agendar", "agendada"].includes(e.estado));
  const critDe = (g: string | null) => (crit ?? []).filter((q) => (q.guion_seccion as unknown as { guion_id: string } | null)?.guion_id === g).map((q) => q.id);
  const fuerzaDe = (id: string) => {
    const fs = (fuentes ?? []).filter((f) => f.hallazgo_id === id);
    return { e: new Set(fs.filter((f) => f.entrevista_id).map((f) => f.entrevista_id)).size, d: new Set(fs.filter((f) => f.documento_id).map((f) => f.documento_id)).size };
  };
  const validadoDe = new Map(H.map((h) => [h.id, h.estado === "validado"]));
  const citas = (fuentes ?? []).filter((f) => f.cita_verificada && f.entrevista_id)
    .sort((a, b) => Number(validadoDe.get(b.hallazgo_id)) - Number(validadoDe.get(a.hallazgo_id))).slice(0, 4);

  // Próximos pasos sugeridos a partir de los huecos de evidencia
  const pasos: { texto: string; href: string; accion: string; tono: string }[] = [];
  if (!realizadas.length) pasos.push({ texto: E.length ? "Hay entrevistas en el plan pero ninguna realizada" : "Ninguna entrevista planificada en esta área", href: `${base}/entrevistas?nuevo=1&area=${resumen.id}`, accion: "Planificar", tono: "bad" });
  const nivelesHechos = new Set(realizadas.map((e) => e.nivel));
  const faltan = ["vp", "gerencia"].filter((n) => !nivelesHechos.has(n) && realizadas.length);
  if (faltan.length) pasos.push({ texto: `Sin voz de nivel ${faltan.map((n) => NIVELES[n]).join(" ni ")}`, href: `${base}/entrevistas?nuevo=1&area=${resumen.id}`, accion: "Agendar", tono: "warn" });
  if (veEvidencia) {
    const vacias = dims.filter((d) => !H.some((h) => h.dimension === d));
    if (vacias.length && realizadas.length) pasos.push({ texto: `Sin hallazgos en ${vacias.map((d) => etiquetaDimension(d, p)).join(", ")}`, href: `${base}/guiones`, accion: "Ajustar guion", tono: "info" });
    const solos = H.filter((h) => { const x = fuerzaDe(h.id); return x.e + x.d < 2; });
    if (solos.length) pasos.push({ texto: `${solos.length} hallazgo(s) con una sola fuente: buscar documento o segunda entrevista`, href: `${base}/hallazgos?area=${resumen.id}`, accion: "Ver", tono: "warn" });
    const prop = H.filter((h) => h.estado === "propuesto");
    if (esPm && prop.length) pasos.push({ texto: `${prop.length} hallazgo(s) por validar`, href: `${base}/hallazgos?area=${resumen.id}&estado=propuesto`, accion: "Validar", tono: "info" });
  }
  pasos.push({ texto: "Cuando se importe la estructura (F2) aquí se verán unidades, cargos y dotación del área", href: `${base}/ficha`, accion: "F2", tono: "info" });

  return (
    <>
      <div className="flex flex-col gap-2">
        <Link href={`${base}/areas`} className="text-xs text-muted">Áreas 360° /</Link>
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-sm text-accent">{resumen.codigo}</span>
          <h2 className="font-display text-xl font-semibold">{resumen.nombre}</h2>
          <Chip tono={NIVEL_EVIDENCIA[resumen.nivel].tono}>{NIVEL_EVIDENCIA[resumen.nivel].label}</Chip>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip>{resumen.entrevistas.realizadas}/{resumen.entrevistas.plan} entrevistas</Chip>
          {veEvidencia && <><Chip tono="acc">{resumen.hallazgos.vivos} hallazgos · {resumen.hallazgos.validados} validados</Chip><Chip>{resumen.citas} citas verificadas</Chip><Chip>{resumen.documentosCitados} documentos citados</Chip></>}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        {veEvidencia && (
          <Seccion titulo="Hallazgos por dimensión">
            <div className="card flex flex-col gap-2.5 p-4">
              {dims.map((d) => {
                const del = H.filter((h) => h.dimension === d);
                const max = Math.max(1, ...dims.map((x) => H.filter((h) => h.dimension === x).length));
                return (
                  <Link key={d} href={`${base}/hallazgos?area=${resumen.id}&dimension=${d}`} className="hover:opacity-80">
                    <BarraApilada etiqueta={etiquetaDimension(d, p)} total={max} partes={[{ nombre: "Validados", color: "var(--ok)", valor: del.filter((h) => h.estado === "validado").length }, { nombre: "Propuestos", color: "var(--info)", valor: del.filter((h) => h.estado === "propuesto").length }]} />
                  </Link>
                );
              })}
            </div>
          </Seccion>
        )}
        {veEvidencia && (
          <Seccion titulo="Lo que dicen">
            <div className="card flex flex-col gap-3 p-4">
              {citas.map((c, i) => (
                <blockquote key={i} className="border-l-2 border-accent pl-3 text-sm">
                  «{c.cita_textual}»
                  <span className="mt-1 block font-mono text-xs text-muted">{entDe.get(c.entrevista_id!)?.codigo} · {mmss(c.t_inicio_s ?? 0)}{entDe.get(c.entrevista_id!)?.nivel ? ` · ${NIVELES[entDe.get(c.entrevista_id!)!.nivel!] ?? ""}` : ""}</span>
                </blockquote>
              ))}
              {!citas.length && <p className="text-sm text-muted">Sin citas verificadas todavía.</p>}
            </div>
          </Seccion>
        )}
        <Seccion titulo="Entrevistas del área" accion={<Link className="text-sm text-accent" href={`${base}/entrevistas?area=${resumen.id}`}>Ver en lista</Link>}>
          <div className="card divide-y divide-line">
            {E.map((e) => {
              const qs = critDe(e.guion_id);
              const cs = (cob ?? []).filter((c) => c.entrevista_id === e.id && qs.includes(c.pregunta_id));
              return (
                <Link key={e.id} href={`${base}/entrevistas?sel=${e.codigo}`} className="flex items-center justify-between gap-2 px-4 py-2.5 text-sm hover:bg-surface-2">
                  <span className="min-w-0"><span className="font-mono text-accent">{e.codigo}</span> <span className="text-muted">{e.nivel ? NIVELES[e.nivel] ?? e.nivel : ""}{e.fecha ? ` · ${fechaCorta(diaCaracas(e.fecha))}` : ""}</span></span>
                  <span className="flex items-center gap-2">{qs.length > 0 && <Medidor cubiertas={cs.filter((c) => c.estado === "cubierta").length} parciales={cs.filter((c) => c.estado === "parcial").length} total={qs.length} />}<Chip tono={ESTADOS_ENTREVISTA[e.estado]?.tono}>{ESTADOS_ENTREVISTA[e.estado]?.label}</Chip></span>
                </Link>
              );
            })}
            {!E.length && <p className="px-4 py-4 text-sm text-muted">Sin entrevistas asignadas a esta área.</p>}
          </div>
        </Seccion>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        {veEvidencia && (
          <Seccion titulo="Hallazgos del área" accion={<Link className="text-sm text-accent" href={`${base}/hallazgos?area=${resumen.id}`}>Abrir en Hallazgos</Link>}>
            <div className="card divide-y divide-line">
              {H.map((h) => { const x = fuerzaDe(h.id); return (
                <Link key={h.id} href={`${base}/hallazgos?sel=${h.id}&area=${resumen.id}`} className="grid grid-cols-[64px_minmax(0,1fr)_auto_auto] items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-2">
                  <span className="font-mono text-xs text-accent">{h.codigo}</span>
                  <span className="min-w-0 truncate">{h.titulo} <span className="text-xs text-muted">· {etiquetaDimension(h.dimension, p)}</span></span>
                  <Fuerza entrevistas={x.e} documentos={x.d} />
                  <Chip tono={ESTADOS_HALLAZGO[h.estado]?.tono}>{ESTADOS_HALLAZGO[h.estado]?.label}</Chip>
                </Link>
              ); })}
              {!H.length && <p className="px-4 py-4 text-sm text-muted">Sin hallazgos en esta área.</p>}
            </div>
            {(docs ?? []).length > 0 && <p className="text-xs text-muted">Documentos citados: {(docs ?? []).map((d) => docDe.get(d.id)?.titulo).join(" · ")}</p>}
          </Seccion>
        )}
        <Seccion titulo="Próximos pasos sugeridos">
          <div className="flex flex-col gap-1.5">
            {pasos.map((x, i) => (
              <Link key={i} href={x.href} className={`alerta-fila ${x.tono}`}><span className="min-w-0">{x.texto}</span><span className="text-xs font-semibold text-accent">{x.accion} →</span></Link>
            ))}
          </div>
        </Seccion>
      </div>
    </>
  );
}
