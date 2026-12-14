import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Chip } from "@/components/ui";
import { Medidor } from "@/components/datos";
import { mascaraDe } from "@/lib/nombres";
import { supa } from "@/lib/supabase/server";
import { efectivo, filtrosDe } from "@/lib/filtros";
import { ESTADOS_ENTREVISTA, NIVELES, diaCaracas, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { crearEntrevista } from "./actions";

const SERIES: Record<string, string> = { E: "Entrevista en profundidad", S: "Sesión con el cliente", I: "Sesión interna del equipo" };
const COLUMNAS: { titulo: string; estados: string[] }[] = [
  { titulo: "Por agendar", estados: ["por_agendar"] },
  { titulo: "Agendada", estados: ["agendada"] },
  { titulo: "Transcripción", estados: ["realizada", "cargada", "rechazada", "por_mapear"] },
  { titulo: "Minuta", estados: ["en_proceso_ia", "error_ia", "minuta_borrador"] },
  { titulo: "Revisada", estados: ["revisada", "cerrada"] },
];

export default async function Entrevistas({ params, searchParams }: PageProps<"/p/[codigo]/entrevistas">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const veEvidencia = rol !== "coordinacion";
  const g = await filtrosDe(p.codigo);
  const area = efectivo(sp.area, g.area);
  const estado = typeof sp.estado === "string" ? sp.estado : "";
  const vista = sp.vista === "tablero" ? "tablero" : "tabla";
  const sel = typeof sp.sel === "string" ? sp.sel.toUpperCase() : "";
  const base = `/p/${p.codigo}/entrevistas`;
  const s = await supa();
  const ev = s.schema("evidencia");
  const [{ data: ents }, { data: areas }, { data: guiones }, { data: cob }, { data: crit }, { data: fuentes }] = await Promise.all([
    ev.from("entrevista").select("id, codigo, serie, area_id, area, nivel, estado, fecha, duracion_min, guion_id").eq("proyecto_id", p.id).order("serie").order("numero"),
    s.schema("core").from("area").select("id, codigo, nombre").eq("proyecto_id", p.id).order("orden").order("codigo"),
    ev.from("guion").select("id, codigo, nombre, estado").eq("proyecto_id", p.id).neq("estado", "retirado").order("codigo"),
    ev.from("entrevista_cobertura").select("entrevista_id, pregunta_id, estado").eq("proyecto_id", p.id),
    ev.from("pregunta").select("id, texto, seccion_id, guion_seccion:seccion_id(guion_id)").eq("proyecto_id", p.id).eq("critica", true),
    veEvidencia ? ev.from("hallazgo_fuente").select("entrevista_id, hallazgo_id").eq("proyecto_id", p.id).eq("tipo", "entrevista") : Promise.resolve({ data: [] as { entrevista_id: string; hallazgo_id: string }[] }),
  ]);
  const A = areas ?? [];
  const todas = ents ?? [];
  const filtradas = todas.filter((e) => (!area || (area === "sin" ? !e.area_id : e.area_id === area)) && (!estado || e.estado === estado));
  const critDe = (guionId: string | null) => (crit ?? []).filter((q) => (q.guion_seccion as unknown as { guion_id: string } | null)?.guion_id === guionId);
  const cobDe = (eid: string, guionId: string | null) => {
    const qs = critDe(guionId);
    const cs = (cob ?? []).filter((c) => c.entrevista_id === eid && qs.some((q) => q.id === c.pregunta_id));
    return { total: qs.length, cubiertas: cs.filter((c) => c.estado === "cubierta").length, parciales: cs.filter((c) => c.estado === "parcial").length, qs, cs };
  };
  const hallDe = (eid: string) => new Set((fuentes ?? []).filter((x) => x.entrevista_id === eid).map((x) => x.hallazgo_id)).size;
  const areaDe = new Map(A.map((a) => [a.id, a]));
  const q = (cambios: Record<string, string>) => {
    const u = new URLSearchParams(Object.entries({ vista: vista === "tablero" ? "tablero" : "", estado, area: typeof sp.area === "string" ? sp.area : "", sel, ...cambios }).filter(([, v]) => v) as [string, string][]);
    return `${base}${u.size ? `?${u}` : ""}`;
  };

  // Panel lateral de la entrevista seleccionada
  const e = todas.find((x) => x.codigo === sel) ?? null;
  let panel = null;
  if (e && vista === "tabla") {
    const [{ data: min }, { data: hs }] = await Promise.all([
      veEvidencia ? ev.from("minuta").select("estado, contenido, version").eq("entrevista_id", e.id).neq("estado", "reemplazada").order("version", { ascending: false }).limit(1).maybeSingle() : Promise.resolve({ data: null }),
      veEvidencia ? ev.from("hallazgo").select("id, codigo, titulo, estado").in("id", [...new Set((fuentes ?? []).filter((x) => x.entrevista_id === e.id).map((x) => x.hallazgo_id))]) : Promise.resolve({ data: [] as { id: string; codigo: string; titulo: string; estado: string }[] }),
    ]);
    const c = cobDe(e.id, e.guion_id);
    const pendientes = c.qs.filter((qq) => c.cs.find((x) => x.pregunta_id === qq.id)?.estado !== "cubierta");
    const resumen = (await mascaraDe(p))((min?.contenido as { resumen?: string } | undefined)?.resumen);
    const guion = (guiones ?? []).find((x) => x.id === e.guion_id);
    panel = (
      <aside className="card panel-lateral flex flex-col gap-3 p-4" aria-label={`Detalle de ${e.codigo}`}>
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono text-base font-semibold text-accent">{e.codigo}</span>
          <Link href={q({ sel: "" })} className="text-xs text-muted" aria-label="Cerrar panel">Cerrar ✕</Link>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <Chip tono={ESTADOS_ENTREVISTA[e.estado]?.tono}>{ESTADOS_ENTREVISTA[e.estado]?.label}</Chip>
          {e.area_id && <Chip tono="acc">{areaDe.get(e.area_id)?.codigo}</Chip>}
          {e.nivel && <Chip>{NIVELES[e.nivel] ?? e.nivel}</Chip>}
        </div>
        <dl className="grid grid-cols-[90px_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm">
          <dt className="text-muted">Área</dt><dd>{e.area ?? "—"}</dd>
          <dt className="text-muted">Fecha</dt><dd className="tabular">{e.fecha ? new Date(e.fecha).toLocaleString("es-VE", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Caracas" }) : "Sin fecha"}{e.duracion_min ? ` · ${e.duracion_min} min` : ""}</dd>
          <dt className="text-muted">Guion</dt><dd>{guion ? `${guion.codigo} · ${guion.nombre}` : <span className="text-warn">Sin guion</span>}</dd>
        </dl>
        {veEvidencia && (
          <div className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Minuta {min ? `v${min.version} · ${min.estado}` : ""}</h3>
            <p className="line-clamp-6 text-sm">{resumen || "Todavía sin minuta. Al cargar la transcripción y mapear hablantes se genera aquí."}</p>
          </div>
        )}
        {c.total > 0 && (
          <div className="flex flex-col gap-1.5">
            <h3 className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide text-muted">Preguntas críticas <Medidor cubiertas={c.cubiertas} parciales={c.parciales} total={c.total} /></h3>
            {pendientes.length ? <ul className="flex flex-col gap-1 text-sm">{pendientes.slice(0, 5).map((qq) => <li key={qq.id} className="flex gap-2"><span className="text-bad">•</span>{qq.texto}</li>)}</ul> : <p className="text-sm text-ok">Todas cubiertas.</p>}
          </div>
        )}
        {veEvidencia && (
          <div className="flex flex-col gap-1.5">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted">Hallazgos que la citan ({hs?.length ?? 0})</h3>
            {(hs ?? []).map((h) => <Link key={h.id} href={`/p/${p.codigo}/hallazgos?sel=${h.id}`} className="text-sm hover:text-accent"><span className="font-mono text-xs text-accent">{h.codigo}</span> {h.titulo}</Link>)}
          </div>
        )}
        <Link href={`${base}/${e.codigo}`} className="btn self-start">Abrir entrevista</Link>
      </aside>
    );
  }

  const conteo = (k: string) => todas.filter((x) => x.estado === k && (!area || (area === "sin" ? !x.area_id : x.area_id === area))).length;
  const puedeCrear = rol === "socio_admin" || rol === "pm" || rol === "coordinacion";

  return (
    <>
      <Aviso error={sp.error} ok={sp.ok} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <Link href={q({ estado: "" })}><Chip tono={!estado ? "acc" : "muted"}>Todas · {todas.filter((x) => !area || (area === "sin" ? !x.area_id : x.area_id === area)).length}</Chip></Link>
          {Object.entries(ESTADOS_ENTREVISTA).map(([k, v]) => { const n = conteo(k); return n ? <Link key={k} href={q({ estado: estado === k ? "" : k })}><Chip tono={estado === k ? "acc" : v.tono}>{v.label} · {n}</Chip></Link> : null; })}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {veEvidencia && <Link href={`${base}/resumen`} className="btn-ghost py-1.5">Resumen general</Link>}
          <div className="inline-flex overflow-hidden rounded-lg border border-line text-sm">
            <Link href={q({ vista: "" })} className={`px-3 py-1.5 ${vista === "tabla" ? "bg-accent text-white" : ""}`}>Tabla</Link>
            <Link href={q({ vista: "tablero", sel: "" })} className={`px-3 py-1.5 ${vista === "tablero" ? "bg-accent text-white" : ""}`}>Tablero</Link>
          </div>
        </div>
      </div>
      {area && <p className="-mt-3 text-xs text-muted">Filtrado por área <b className="text-fg">{area === "sin" ? "sin área" : areaDe.get(area)?.codigo}</b>. {typeof sp.area !== "string" && "Viene del filtro global."} <Link href={q({ area: "" })} className="text-accent">Ver todas</Link></p>}

      {vista === "tablero" ? (
        <div className="grid gap-3 overflow-x-auto md:grid-cols-5">
          {COLUMNAS.map((col) => {
            const xs = filtradas.filter((x) => col.estados.includes(x.estado));
            return (
              <div key={col.titulo} className="flex min-w-[200px] flex-col gap-2 rounded-lg bg-surface-2 p-2.5">
                <h3 className="flex justify-between px-1 text-xs font-semibold uppercase tracking-wide text-muted">{col.titulo}<span className="font-mono">{xs.length}</span></h3>
                {xs.map((x) => {
                  const c = cobDe(x.id, x.guion_id);
                  return (
                    <Link key={x.id} href={`${base}/${x.codigo}`} className="card flex flex-col gap-1 p-2.5 text-sm hover:border-accent">
                      <span className="flex items-center justify-between"><b className="font-mono text-accent">{x.codigo}</b>{x.fecha && <span className="text-xs text-muted tabular">{fechaCorta(diaCaracas(x.fecha))}</span>}</span>
                      <span className="truncate text-muted">{x.area ?? "Área por definir"}</span>
                      <span className="flex items-center justify-between gap-2">
                        {c.total ? <Medidor cubiertas={c.cubiertas} parciales={c.parciales} total={c.total} /> : <span className="text-xs text-muted">{x.guion_id ? "Guion sin críticas" : "Sin guion"}</span>}
                        {x.estado === "error_ia" || x.estado === "rechazada" ? <Chip tono="bad">{ESTADOS_ENTREVISTA[x.estado].label}</Chip> : null}
                      </span>
                    </Link>
                  );
                })}
              </div>
            );
          })}
        </div>
      ) : (
        <div className={`grid gap-4 ${panel ? "xl:grid-cols-[minmax(0,1fr)_380px]" : ""}`}>
          <div className="card overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
                  <th className="px-4 py-2.5 font-medium">Código</th><th className="px-4 py-2.5 font-medium">Área · nivel</th><th className="px-4 py-2.5 font-medium">Fecha</th><th className="px-4 py-2.5 font-medium">Estado</th><th className="px-4 py-2.5 font-medium">Críticas</th>{veEvidencia && <th className="px-4 py-2.5 text-right font-medium">Hallazgos</th>}
                </tr>
              </thead>
              <tbody>
                {!filtradas.length && <tr><td colSpan={6} className="px-4 py-6 text-muted">{todas.length ? "Ninguna entrevista con estos filtros." : "Aún no hay entrevistas. Agrega la primera al plan."}</td></tr>}
                {filtradas.map((x) => {
                  const c = cobDe(x.id, x.guion_id);
                  const enlace = q({ sel: x.codigo });
                  return (
                    <tr key={x.id} className={`border-b border-line last:border-0 hover:bg-surface-2 ${x.codigo === sel ? "fila-sel" : ""}`}>
                      <td className="px-4 py-2.5"><Link href={enlace} className="font-mono text-accent">{x.codigo}</Link>{x.serie !== "E" && <span className="ml-2 text-xs text-muted">{x.serie === "S" ? "sesión" : "interna"}</span>}</td>
                      <td className="px-4 py-2.5"><Link href={enlace} className="block"><span className="block max-w-[260px] truncate">{x.area ?? "—"}</span><span className="text-xs text-muted">{x.nivel ? NIVELES[x.nivel] ?? x.nivel : ""}</span></Link></td>
                      <td className="px-4 py-2.5 text-muted tabular">{x.fecha ? fechaCorta(diaCaracas(x.fecha)) : "—"}</td>
                      <td className="px-4 py-2.5"><Chip tono={ESTADOS_ENTREVISTA[x.estado]?.tono}>{ESTADOS_ENTREVISTA[x.estado]?.label}</Chip></td>
                      <td className="px-4 py-2.5">{c.total ? <Medidor cubiertas={c.cubiertas} parciales={c.parciales} total={c.total} /> : <span className="text-xs text-muted">{x.guion_id ? "—" : "Sin guion"}</span>}</td>
                      {veEvidencia && <td className="px-4 py-2.5 text-right font-mono tabular">{hallDe(x.id) || "—"}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {panel}
        </div>
      )}

      {puedeCrear && (
        <details className="card" open={sp.nuevo === "1"}>
          <summary className="cursor-pointer px-5 py-3 font-display font-semibold">+ Nueva entrevista</summary>
          <form action={crearEntrevista} className="grid gap-4 border-t border-line p-5 sm:grid-cols-2 lg:grid-cols-6">
            <input type="hidden" name="proyecto_id" value={p.id} />
            <input type="hidden" name="codigo_proyecto" value={p.codigo} />
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">Tipo
              <select name="serie" className="input" defaultValue="E">{Object.entries(SERIES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            {A.length > 0 ? (
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted lg:col-span-2">Área
                <select name="area_id" className="input" defaultValue={area && area !== "sin" ? area : ""}><option value="">Sin área</option>{A.map((a) => <option key={a.id} value={a.id}>{a.codigo} · {a.nombre}</option>)}</select>
              </label>
            ) : (
              <label className="flex flex-col gap-1.5 text-xs font-medium text-muted lg:col-span-2">Área o vicepresidencia
                <input name="area" className="input" placeholder="Carga las áreas en la ficha para elegirlas de una lista" />
              </label>
            )}
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">Nivel
              <select name="nivel" className="input" defaultValue="vp">{Object.entries(NIVELES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">Guion
              <select name="guion_id" className="input" defaultValue=""><option value="">Sin guion</option>{(guiones ?? []).map((x) => <option key={x.id} value={x.id}>{x.codigo}{x.estado === "borrador" ? " (borrador)" : ""}</option>)}</select>
            </label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-muted">Fecha y hora
              <input name="fecha" type="datetime-local" className="input" />
            </label>
            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-6">
              <button className="btn" type="submit">Crear y asignar código</button>
              <span className="text-xs text-muted">El código se asigna solo (p. ej. {p.codigo}-E01). No se registra el nombre de la persona.</span>
            </div>
          </form>
        </details>
      )}
    </>
  );
}
