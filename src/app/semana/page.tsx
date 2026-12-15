import Link from "next/link";
import { Shell } from "@/components/shell/Shell";
import { Chip, Seccion } from "@/components/ui";
import { Cifra } from "@/components/datos";
import { supa } from "@/lib/supabase/server";
import { requerirEquipo } from "@/lib/sesion";
import { ESTADOS_ENTREVISTA, NIVELES, diaCaracas, fechaCorta, hoyCaracas } from "@/lib/datos";

type Item = { tono: "bad" | "warn" | "info"; titulo: string; detalle: string; href: string; accion: string; peso: number; proyecto: string };
const dias = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);

export default async function MiSemana() {
  const yo = await requerirEquipo();
  const s = await supa();
  const hoy = hoyCaracas();
  const ev = s.schema("evidencia");
  const [{ data: proyectos }, { data: ents }, { data: hall }, { data: reqs }, { data: crit }, { data: cob }] = await Promise.all([
    s.schema("core").from("proyecto").select("id, codigo, nombre").in("estado", ["activo", "pausado"]).order("codigo"),
    ev.from("entrevista").select("id, codigo, proyecto_id, area, nivel, estado, fecha, consultores, guion_id, actualizado_en").neq("estado", "cancelada"),
    ev.from("hallazgo").select("id, proyecto_id, estado, origen").eq("estado", "propuesto"),
    ev.from("requerimiento").select("id, proyecto_id, bloque, estado, fecha_solicitud").eq("estado", "solicitado"),
    ev.from("pregunta").select("id, texto, proyecto_id, guion_seccion:seccion_id(guion_id)").eq("critica", true),
    ev.from("entrevista_cobertura").select("entrevista_id, pregunta_id, estado"),
  ]);
  const { data: obsCli } = await s.schema("entregables").from("observacion").select("proyecto_id").eq("estado", "abierta");
  const { data: dudas } = await s.schema("org").from("decision_pendiente").select("id, codigo, proyecto_id, pregunta, creado_en").eq("asignada_a", yo.id).eq("estado", "abierta");
  const P = proyectos ?? [];
  const roles = new Map(await Promise.all(P.map(async (p) => [p.id, ((await s.schema("core").rpc("rol_en_proyecto", { p_proyecto: p.id })).data as string | null) ?? null] as const)));
  const esPmDe = (pid: string) => ["socio_admin", "pm"].includes(roles.get(pid) ?? "");
  const cod = new Map(P.map((p) => [p.id, p.codigo]));
  const E = (ents ?? []).filter((e) => cod.has(e.proyecto_id));
  const mias = E.filter((e) => (e.consultores as string[] | null)?.includes(yo.id));
  const misProximas = mias.filter((e) => e.estado === "agendada" && e.fecha && diaCaracas(e.fecha) >= hoy && dias(hoy, diaCaracas(e.fecha)) <= 7);
  const misMinutas = mias.filter((e) => e.estado === "minuta_borrador");
  const porValidar = (hall ?? []).filter((h) => esPmDe(h.proyecto_id));
  const vencidos = (reqs ?? []).filter((r) => esPmDe(r.proyecto_id) && r.fecha_solicitud && dias(r.fecha_solicitud, hoy) > 14);

  // Preguntas críticas que siguen sin cubrir en ninguna entrevista realizada con el mismo guion
  const cubierta = new Set((cob ?? []).filter((c) => c.estado === "cubierta").map((c) => c.pregunta_id));
  const abiertasDe = (guionId: string | null) => (crit ?? []).filter((q) => (q.guion_seccion as unknown as { guion_id: string } | null)?.guion_id === guionId && !cubierta.has(q.id));

  const items: Item[] = [];
  for (const e of misMinutas) {
    const d = dias(diaCaracas(e.actualizado_en), hoy);
    items.push({ tono: d >= 2 ? "bad" : "warn", titulo: `Revisar minuta ${e.codigo}`, detalle: `${e.area ?? "Sin área"} · generada hace ${d} día(s)`, href: `/p/${cod.get(e.proyecto_id)}/entrevistas/${e.codigo}`, accion: "Revisar", peso: d >= 2 ? 10 : 8, proyecto: cod.get(e.proyecto_id)! });
  }
  for (const e of mias.filter((x) => x.estado === "realizada")) {
    items.push({ tono: "warn", titulo: `Cargar transcripción de ${e.codigo}`, detalle: e.area ?? "Sin área", href: `/p/${cod.get(e.proyecto_id)}/entrevistas/${e.codigo}`, accion: "Cargar", peso: 7, proyecto: cod.get(e.proyecto_id)! });
  }
  for (const e of misProximas) {
    const ab = abiertasDe(e.guion_id);
    items.push({ tono: e.guion_id ? "info" : "warn", titulo: `Preparar ${e.codigo}`, detalle: `${new Date(e.fecha!).toLocaleString("es-VE", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "America/Caracas" })} · ${e.guion_id ? `${ab.length} pregunta(s) crítica(s) aún abiertas en el proyecto` : "sin guion asignado"}`, href: `/p/${cod.get(e.proyecto_id)}/entrevistas/${e.codigo}`, accion: e.guion_id ? "Preparar" : "Asignar guion", peso: e.guion_id ? 6 : 8, proyecto: cod.get(e.proyecto_id)! });
  }
  for (const p of P.filter((x) => esPmDe(x.id))) {
    const hv = porValidar.filter((h) => h.proyecto_id === p.id);
    if (hv.length) items.push({ tono: "info", titulo: `Validar ${hv.length} hallazgo(s)`, detalle: `${hv.filter((h) => h.origen === "ia").length} propuestos por la IA`, href: `/p/${p.codigo}/hallazgos?estado=propuesto`, accion: "Validar", peso: 5, proyecto: p.codigo });
    const oc = (obsCli ?? []).filter((o) => o.proyecto_id === p.id).length;
    if (oc) items.push({ tono: "bad", titulo: `Responder ${oc} observación(es) del cliente al informe`, detalle: "Las dejó el comité en el portal", href: `/p/${p.codigo}/informe`, accion: "Responder", peso: 9, proyecto: p.codigo });
    const rv = vencidos.filter((r) => r.proyecto_id === p.id);
    if (rv.length) items.push({ tono: "bad", titulo: `${rv.length} documento(s) del cliente con más de 14 días`, detalle: `Bloques ${[...new Set(rv.map((r) => r.bloque))].sort().join(", ")}`, href: `/p/${p.codigo}/documentos`, accion: "Recordar", peso: 7, proyecto: p.codigo });
    const sinGuion = E.filter((e) => e.proyecto_id === p.id && e.estado === "agendada" && !e.guion_id && e.fecha && dias(hoy, diaCaracas(e.fecha)) <= 7 && diaCaracas(e.fecha) >= hoy && !mias.includes(e));
    if (sinGuion.length) items.push({ tono: "warn", titulo: `${sinGuion.length} entrevista(s) de esta semana sin guion`, detalle: sinGuion.map((e) => e.codigo).join(", "), href: `/p/${p.codigo}/entrevistas`, accion: "Asignar", peso: 6, proyecto: p.codigo });
  }
  for (const d of dudas ?? []) {
    if (!cod.has(d.proyecto_id)) continue;
    items.push({ tono: dias(diaCaracas(d.creado_en), hoy) >= 3 ? "bad" : "warn", titulo: `Responder ${d.codigo}`, detalle: d.pregunta, href: `/p/${cod.get(d.proyecto_id)}/dudas?ver=mias#d-${d.id}`, accion: "Responder", peso: 9, proyecto: cod.get(d.proyecto_id)! });
  }
  items.sort((a, b) => b.peso - a.peso);

  const agenda = (mias.length ? mias : E).filter((e) => e.estado === "agendada" && e.fecha && diaCaracas(e.fecha) >= hoy && dias(hoy, diaCaracas(e.fecha)) <= 14)
    .sort((a, b) => a.fecha!.localeCompare(b.fecha!));
  const abiertas = misProximas.filter((e) => e.guion_id).flatMap((e) => abiertasDe(e.guion_id).map((q) => ({ e, q })));

  return (
    <Shell>
      <div className="flex flex-col gap-6">
        <div>
          <h1 className="font-display text-2xl font-semibold">Mi semana</h1>
          <p className="text-sm text-muted">{yo.nombre.split(" ")[0]}, esto es lo que te toca en {P.length} proyecto(s). Ordenado por urgencia.</p>
        </div>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Cifra valor={misProximas.length} etiqueta="Tus entrevistas en los próximos 7 días" />
          <Cifra valor={misMinutas.length} etiqueta="Tus minutas por revisar" cambio={misMinutas.length ? { texto: "pendiente", bueno: false } : null} />
          <Cifra valor={porValidar.length} etiqueta="Hallazgos por validar (como PM)" />
          <Cifra valor={vencidos.length} etiqueta="Documentos del cliente vencidos" cambio={vencidos.length ? { texto: "+14 días", bueno: false } : null} />
        </div>
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
          <Seccion titulo={`Tu bandeja (${items.length})`}>
            <div className="flex flex-col gap-1.5">
              {items.map((x, i) => (
                <Link key={i} href={x.href} className={`alerta-fila ${x.tono}`}>
                  <span className="min-w-0"><b className="font-semibold">{x.titulo}</b> <span className="font-mono text-xs text-accent">{x.proyecto}</span><span className="block truncate text-xs text-muted">{x.detalle}</span></span>
                  <span className="text-xs font-semibold text-accent">{x.accion} →</span>
                </Link>
              ))}
              {!items.length && <div className="card p-5 text-sm text-muted">Nada pendiente por ahora. Cuando te asignen entrevistas o haya minutas por revisar, aparecen aquí.</div>}
            </div>
          </Seccion>
          <Seccion titulo="Agenda · próximos 14 días">
            <div className="card divide-y divide-line">
              {agenda.map((e) => (
                <Link key={e.id} href={`/p/${cod.get(e.proyecto_id)}/entrevistas/${e.codigo}`} className="grid grid-cols-[88px_minmax(0,1fr)_auto] items-center gap-3 px-4 py-2.5 text-sm hover:bg-surface-2">
                  <span className="font-mono text-xs text-muted">{new Date(e.fecha!).toLocaleString("es-VE", { weekday: "short", day: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "America/Caracas" })}</span>
                  <span className="min-w-0 truncate"><b className="font-mono text-accent">{e.codigo}</b> {e.area ?? ""}</span>
                  <span className="text-xs text-muted">{e.nivel ? NIVELES[e.nivel] ?? e.nivel : ""}</span>
                </Link>
              ))}
              {!agenda.length && <p className="px-4 py-4 text-sm text-muted">Sin entrevistas agendadas en los próximos 14 días.</p>}
            </div>
          </Seccion>
        </div>
        {abiertas.length > 0 && (
          <Seccion titulo="Preguntas críticas que siguen abiertas · llévalas a tus próximas entrevistas">
            <div className="card overflow-x-auto">
              <table className="w-full text-sm">
                <thead><tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted"><th className="px-4 py-2 font-medium">Pregunta</th><th className="px-4 py-2 font-medium">Llevar a</th></tr></thead>
                <tbody>
                  {abiertas.slice(0, 20).map(({ e, q }) => (
                    <tr key={e.id + q.id} className="border-b border-line last:border-0">
                      <td className="px-4 py-2">{q.texto}</td>
                      <td className="px-4 py-2 whitespace-nowrap"><Link href={`/p/${cod.get(e.proyecto_id)}/entrevistas/${e.codigo}`} className="font-mono text-accent">{e.codigo}</Link> <span className="text-xs text-muted">{fechaCorta(diaCaracas(e.fecha!))}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Seccion>
        )}
        <Seccion titulo="Tus entrevistas por estado">
          <div className="flex flex-wrap gap-1.5">
            {Object.entries(ESTADOS_ENTREVISTA).map(([k, v]) => { const n = mias.filter((e) => e.estado === k).length; return n ? <Chip key={k} tono={v.tono}>{v.label} · {n}</Chip> : null; })}
            {!mias.length && <span className="text-sm text-muted">No tienes entrevistas asignadas como consultor.</span>}
          </div>
        </Seccion>
      </div>
    </Shell>
  );
}
