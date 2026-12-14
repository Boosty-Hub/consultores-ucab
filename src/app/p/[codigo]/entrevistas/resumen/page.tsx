import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { ESTADOS_ENTREVISTA, NIVELES, diaCaracas, etiquetaDimension, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { enmascarar, mascaraDe } from "@/lib/nombres";
import { supa } from "@/lib/supabase/server";
import { generarSintesis, marcarSintesisRevisada } from "../actions";
import { CopiarTexto, RefrescoAuto } from "../[ent]/Cliente";

type ContenidoMinuta = {
  resumen?: string;
  notas_equipo?: string;
  hallazgos?: { dimension: string; tipo: string; afirmacion: string }[];
  procesos?: { nombre: string }[];
  sistemas?: { nombre: string }[];
  tensiones?: { tema: string; descripcion: string }[];
};
type Sintesis = {
  resumen_ejecutivo?: string;
  temas?: { titulo: string; descripcion: string; dimension: string; tipo: string; fuerza: "patron" | "senal"; entrevistas: string[] }[];
  coincidencias?: { texto: string; entrevistas: string[] }[];
  divergencias?: { tema: string; posiciones: { entrevista: string; postura: string }[] }[];
  tensiones?: { tema: string; descripcion: string; entrevistas: string[] }[];
  vacios?: string[];
  preguntas_siguientes?: { pregunta: string; dirigida_a: string }[];
  alertas?: string[];
};
const TIPO_TONO: Record<string, string> = { brecha: "bad", duplicidad: "warn", vacio: "bad", cuello_botella: "warn", tension: "warn", fortaleza: "ok" };

export default async function ResumenEntrevistas({ params, searchParams }: PageProps<"/p/[codigo]/entrevistas/resumen">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const base = `/p/${p.codigo}/entrevistas`;
  const ruta = `${base}/resumen`;
  if (rol === "coordinacion") {
    return <div className="card p-5 text-sm text-muted">El resumen de las entrevistas es parte de la evidencia y no está disponible para el rol de coordinación.</div>;
  }
  const s = await supa();
  const ev = s.schema("evidencia");
  const [{ data: ents }, { data: mins }, { data: areas }, { data: sins }] = await Promise.all([
    ev.from("entrevista").select("id, codigo, serie, area, area_id, nivel, estado, fecha, duracion_min").eq("proyecto_id", p.id).neq("estado", "cancelada").order("serie").order("numero"),
    ev.from("minuta").select("entrevista_id, version, estado, origen, contenido").eq("proyecto_id", p.id).in("estado", ["revisada", "borrador"]).order("version", { ascending: false }),
    s.schema("core").from("area").select("id, codigo, nombre").eq("proyecto_id", p.id).order("orden").order("codigo"),
    ev.from("sintesis").select("id, version, estado, contenido, verificacion, insumos, modelo, error, creado_en, revisada_en").eq("proyecto_id", p.id).neq("estado", "reemplazada").order("version", { ascending: false }).limit(1),
  ]);
  const E = ents ?? [];
  const mascara = await mascaraDe(p);
  type Min = { entrevista_id: string; version: number; estado: string; origen: string; contenido: ContenidoMinuta };
  const vigente = new Map<string, Min>();
  for (const m of ((mins ?? []) as Min[]).map((x) => ({ ...x, contenido: enmascarar(x.contenido, mascara) }))) {
    const ya = vigente.get(m.entrevista_id);
    if (!ya || (ya.estado !== "revisada" && m.estado === "revisada")) vigente.set(m.entrevista_id, m);
  }
  const conMinuta = E.filter((e) => vigente.has(e.id) && (vigente.get(e.id)!.contenido?.resumen?.trim() || (vigente.get(e.id)!.contenido?.hallazgos ?? []).length));
  const sinMinuta = E.filter((e) => !conMinuta.includes(e));
  const realizadas = E.filter((e) => !["por_agendar", "agendada"].includes(e.estado));
  const minutos = realizadas.reduce((a, e) => a + (e.duracion_min ?? 0), 0);
  const A = areas ?? [];
  const areasCubiertas = A.filter((a) => realizadas.some((e) => e.area_id === a.id)).length;

  // Agregados de las minutas con IA (cuando las haya).
  const hallazgos = conMinuta.flatMap((e) => (vigente.get(e.id)!.contenido.hallazgos ?? []).map((h) => ({ ...h, codigo: e.codigo })));
  const porDimension = new Map<string, number>();
  for (const h of hallazgos) porDimension.set(h.dimension, (porDimension.get(h.dimension) ?? 0) + 1);
  const menciones = (k: "procesos" | "sistemas") => {
    const m = new Map<string, Set<string>>();
    for (const e of conMinuta) for (const x of vigente.get(e.id)!.contenido[k] ?? []) {
      const clave = x.nombre.trim();
      if (!m.has(clave)) m.set(clave, new Set());
      m.get(clave)!.add(e.codigo);
    }
    return [...m.entries()].sort((a, b) => b[1].size - a[1].size).slice(0, 15);
  };
  const procesos = menciones("procesos");
  const sistemas = menciones("sistemas");

  const sin = sins?.[0];
  const contenido = enmascarar((sin?.contenido ?? {}) as Sintesis, mascara);
  const insumos = (sin?.insumos ?? []) as { codigo: string; version: number }[];
  const desactualizada = sin && ["borrador", "revisada"].includes(sin.estado)
    ? conMinuta.filter((e) => { const i = insumos.find((x) => x.codigo === e.codigo); return !i || i.version !== vigente.get(e.id)!.version; }).map((e) => e.codigo)
    : [];
  const enlace = (c: string) => <Link key={c} href={`${base}/${c}`} className="font-mono text-xs text-accent hover:underline">{c}</Link>;

  const texto = [
    `RESUMEN DE ENTREVISTAS · ${p.codigo}`,
    "",
    ...conMinuta.flatMap((e) => {
      const m = vigente.get(e.id)!;
      return [`${e.codigo} · ${e.area ?? "sin área"}${e.nivel ? ` · ${NIVELES[e.nivel] ?? e.nivel}` : ""} (minuta v${m.version}, ${m.estado})`, m.contenido.resumen ?? "", ...(m.contenido.notas_equipo ? [`Lectura del equipo: ${m.contenido.notas_equipo}`] : []), ""];
    }),
  ].join("\n");

  return (
    <>
      <RefrescoAuto activo={sin?.estado === "procesando"} />
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-baseline gap-3">
          <Link href={base} className="text-sm text-muted">Entrevistas /</Link>
          <h2 className="font-display text-xl font-semibold">Resumen general</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          {conMinuta.length > 0 && <CopiarTexto texto={texto} />}
        </div>
      </div>
      <Aviso ok={sp.ok} error={sp.error} />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Kpi valor={`${realizadas.length}/${E.length}`} etiqueta="Entrevistas realizadas" />
        <Kpi valor={conMinuta.length} etiqueta="Con resumen" nota={`${conMinuta.filter((e) => vigente.get(e.id)!.estado === "revisada").length} revisados`} />
        <Kpi valor={minutos ? `${Math.floor(minutos / 60)} h ${minutos % 60} min` : "—"} etiqueta="Conversación grabada" />
        <Kpi valor={A.length ? `${areasCubiertas}/${A.length}` : "—"} etiqueta="Áreas con entrevista" nota={A.length ? undefined : "Carga las áreas en la ficha"} />
        <Kpi valor={hallazgos.length || "—"} etiqueta="Hallazgos propuestos por la IA" />
      </div>

      <Seccion
        titulo="Síntesis transversal"
        accion={sin?.estado !== "procesando" ? (
          <form action={generarSintesis}>
            <input type="hidden" name="proyecto_id" value={p.id} /><input type="hidden" name="ruta" value={ruta} />
            <button className="btn" type="submit" disabled={conMinuta.length < 2}>{sin && sin.estado !== "error" ? "Actualizar con IA" : "Generar resumen general con IA"}</button>
          </form>
        ) : undefined}
      >
        {!sin && (
          <div className="card p-5 text-sm text-muted">
            La IA lee las minutas de todas las entrevistas y arma una síntesis: temas que se repiten, coincidencias, diferencias entre áreas, tensiones, vacíos de información y preguntas para las próximas entrevistas. Cada punto indica de qué entrevistas sale.
            {conMinuta.length < 2 && " Hacen falta al menos dos entrevistas con resumen."}
          </div>
        )}
        {sin?.estado === "procesando" && <div className="card p-5 text-sm">Leyendo las minutas y armando el resumen general… puede tardar uno o dos minutos. La página se actualiza sola.</div>}
        {sin?.estado === "error" && (
          <div className="rounded-lg bg-bad-soft p-4 text-sm text-bad">
            <b>No se pudo generar.</b> {sin.error?.includes("ANTHROPIC_API_KEY") ? "La IA todavía no está activada en la plataforma (falta la clave de la API de Anthropic)." : sin.error}
          </div>
        )}
        {sin && ["borrador", "revisada"].includes(sin.estado) && (
          <div className="flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <Chip tono={sin.estado === "revisada" ? "ok" : "warn"}>v{sin.version} · {sin.estado}</Chip>
              <Chip>IA · {sin.modelo ?? ""}</Chip>
              <Chip>{insumos.length} entrevistas · {fechaCorta(diaCaracas(sin.creado_en))}</Chip>
              {desactualizada.length > 0 && <Chip tono="warn">Hay minutas nuevas o actualizadas: {desactualizada.join(", ")}</Chip>}
              {((sin.verificacion as { alertas?: string[] })?.alertas ?? []).map((a) => <Chip key={a} tono="bad">{a}</Chip>)}
            </div>
            {contenido.resumen_ejecutivo && <div className="card p-5"><p className="whitespace-pre-line text-sm leading-relaxed">{contenido.resumen_ejecutivo}</p></div>}
            {(contenido.temas ?? []).length > 0 && (
              <div className="card p-5">
                <h3 className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted">Temas ({contenido.temas!.length})</h3>
                <ul className="flex flex-col divide-y divide-line">
                  {contenido.temas!.map((t, i) => (
                    <li key={i} className="flex flex-col gap-1 py-2.5 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <b>{t.titulo}</b>
                        <Chip tono="acc">{etiquetaDimension(t.dimension, p)}</Chip>
                        <Chip tono={TIPO_TONO[t.tipo]}>{t.tipo.replace("_", " ")}</Chip>
                        <Chip tono={t.fuerza === "patron" ? "info" : "muted"}>{t.fuerza === "patron" ? "patrón" : "señal a verificar"}</Chip>
                      </div>
                      <p>{t.descripcion}</p>
                      <span className="flex flex-wrap gap-2">{t.entrevistas.map(enlace)}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <div className="grid gap-4 md:grid-cols-2">
              {(contenido.coincidencias ?? []).length > 0 && (
                <div className="card p-5">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Coincidencias</h3>
                  <ul className="flex flex-col gap-2 text-sm">{contenido.coincidencias!.map((c, i) => <li key={i}>{c.texto} <span className="ml-1 inline-flex flex-wrap gap-1.5">{c.entrevistas.map(enlace)}</span></li>)}</ul>
                </div>
              )}
              {(contenido.tensiones ?? []).length > 0 && (
                <div className="card p-5">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Tensiones</h3>
                  <ul className="flex flex-col gap-2 text-sm">{contenido.tensiones!.map((c, i) => <li key={i}><b>{c.tema}</b> · {c.descripcion} <span className="ml-1 inline-flex flex-wrap gap-1.5">{c.entrevistas.map(enlace)}</span></li>)}</ul>
                </div>
              )}
              {(contenido.divergencias ?? []).length > 0 && (
                <div className="card p-5">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Diferencias entre entrevistas</h3>
                  <ul className="flex flex-col gap-3 text-sm">
                    {contenido.divergencias!.map((d, i) => (
                      <li key={i}><b>{d.tema}</b>
                        <ul className="mt-1 flex flex-col gap-1">{d.posiciones.map((x, j) => <li key={j} className="flex gap-2">{enlace(x.entrevista)}<span>{x.postura}</span></li>)}</ul>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {((contenido.vacios ?? []).length > 0 || (contenido.alertas ?? []).length > 0) && (
                <div className="card p-5">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Vacíos y alertas</h3>
                  <ul className="flex flex-col gap-1.5 text-sm">
                    {(contenido.vacios ?? []).map((v, i) => <li key={`v${i}`}>• {v}</li>)}
                    {(contenido.alertas ?? []).map((v, i) => <li key={`a${i}`} className="text-warn">• {v}</li>)}
                  </ul>
                </div>
              )}
              {(contenido.preguntas_siguientes ?? []).length > 0 && (
                <div className="card p-5 md:col-span-2">
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Preguntas para las próximas entrevistas</h3>
                  <ul className="flex flex-col gap-1.5 text-sm">{contenido.preguntas_siguientes!.map((q, i) => <li key={i}>• {q.pregunta} <span className="text-muted">— {q.dirigida_a}</span></li>)}</ul>
                </div>
              )}
            </div>
            {sin.estado === "borrador" && (
              <form action={marcarSintesisRevisada} className="card flex flex-wrap items-center justify-between gap-3 p-4">
                <input type="hidden" name="sintesis_id" value={sin.id} /><input type="hidden" name="ruta" value={ruta} />
                <span className="text-sm text-muted">Contrasta cada tema con las minutas citadas antes de marcar la síntesis como revisada.</span>
                <button className="btn" type="submit">Marcar revisada</button>
              </form>
            )}
          </div>
        )}
      </Seccion>

      {(porDimension.size > 0 || procesos.length > 0 || sistemas.length > 0) && (
        <Seccion titulo="Lo que más se menciona">
          <div className="grid gap-4 md:grid-cols-3">
            {porDimension.size > 0 && (
              <div className="card p-5">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">Hallazgos por dimensión</h3>
                <ul className="flex flex-col gap-1 text-sm">{[...porDimension.entries()].sort((a, b) => b[1] - a[1]).map(([d, n]) => <li key={d} className="flex justify-between gap-2"><span>{etiquetaDimension(d, p)}</span><span className="font-mono tabular">{n}</span></li>)}</ul>
              </div>
            )}
            {([["Procesos", procesos], ["Sistemas", sistemas]] as const).map(([t, xs]) => xs.length > 0 && (
              <div key={t} className="card p-5">
                <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted">{t}</h3>
                <ul className="flex flex-col gap-1.5 text-sm">{xs.map(([n, cs]) => <li key={n} className="flex flex-wrap items-center gap-2">{n} <span className="inline-flex flex-wrap gap-1.5">{[...cs].map(enlace)}</span></li>)}</ul>
              </div>
            ))}
          </div>
        </Seccion>
      )}

      <Seccion titulo={`Resúmenes por entrevista (${conMinuta.length})`}>
        {conMinuta.length === 0 && <div className="card p-5 text-sm text-muted">Todavía no hay entrevistas con minuta.</div>}
        <div className="grid gap-4 lg:grid-cols-2">
          {conMinuta.map((e) => {
            const m = vigente.get(e.id)!;
            return (
              <article key={e.id} className="card flex flex-col gap-2 p-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <Link href={`${base}/${e.codigo}`} className="font-mono text-base font-semibold text-accent">{e.codigo}</Link>
                  <span className="flex flex-wrap gap-1.5">
                    <Chip tono={m.estado === "revisada" ? "ok" : "warn"}>v{m.version} · {m.estado}</Chip>
                    <Chip>{m.origen === "ia" ? "IA" : "manual"}</Chip>
                  </span>
                </div>
                <p className="text-sm">{e.area ?? "Área por definir"}<span className="text-muted">{e.nivel ? ` · ${NIVELES[e.nivel] ?? e.nivel}` : ""}{e.fecha ? ` · ${fechaCorta(diaCaracas(e.fecha))}` : ""}{e.duracion_min ? ` · ${e.duracion_min} min` : ""}</span></p>
                <p className="whitespace-pre-line text-sm leading-relaxed">{m.contenido.resumen || <span className="text-muted">Sin resumen escrito.</span>}</p>
                {m.contenido.notas_equipo && <p className="rounded-lg bg-surface-2 p-3 text-xs"><b>Lectura del equipo:</b> {m.contenido.notas_equipo}</p>}
                {(m.contenido.hallazgos ?? []).length > 0 && <p className="text-xs text-muted">{m.contenido.hallazgos!.length} hallazgos · {(m.contenido.tensiones ?? []).length} tensiones</p>}
              </article>
            );
          })}
        </div>
        {sinMinuta.length > 0 && (
          <p className="text-sm text-muted">Sin minuta todavía: {sinMinuta.map((e, i) => <span key={e.id}>{i > 0 && ", "}<Link href={`${base}/${e.codigo}`} className="font-mono text-accent">{e.codigo}</Link> <span className="text-xs">({ESTADOS_ENTREVISTA[e.estado]?.label})</span></span>)}</p>
        )}
      </Seccion>
    </>
  );
}
