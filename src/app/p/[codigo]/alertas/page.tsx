import Link from "next/link";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi, Seccion } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { REGLAS, configReglas, type Referencia } from "@/lib/reglas";
import { descartarAlerta, evaluarAhora, guardarReglas, reabrirAlerta } from "./actions";

const ESTADOS: Record<string, { label: string; tono: string }> = {
  abierta: { label: "Abiertas", tono: "warn" },
  convertida: { label: "Convertidas en hallazgo", tono: "ok" },
  descartada: { label: "Descartadas", tono: "muted" },
  resuelta: { label: "Resueltas solas", tono: "info" },
};

type Alerta = {
  id: string; regla: string; modulo: string; titulo: string; detalle: string | null; referencias: Referencia[];
  estado: string; motivo: string | null; hallazgo_id: string | null; detectada_en: string; vista_en: string; revisada_en: string | null;
};

export default async function Alertas({ params, searchParams }: PageProps<"/p/[codigo]/alertas">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  if (rol === "coordinacion") return <div className="card p-6 text-sm text-muted">Las alertas cruzan evidencia del proyecto: tu rol (coordinación) no tiene acceso.</div>;
  const esPm = rol === "pm" || rol === "socio_admin";
  const estado = typeof sp.estado === "string" && ESTADOS[sp.estado] ? sp.estado : "abierta";
  const s = await supa();
  const { data } = await s.schema("evidencia").from("alerta")
    .select("id, regla, modulo, titulo, detalle, referencias, estado, motivo, hallazgo_id, detectada_en, vista_en, revisada_en")
    .eq("proyecto_id", p.id).order("detectada_en", { ascending: false });
  const todas = (data ?? []) as Alerta[];
  const cfg = configReglas(p.config as Record<string, unknown>);
  const activas = new Set(REGLAS.filter((r) => cfg[r.clave].activa).map((r) => r.clave));
  const visibles = todas.filter((a) => a.estado === estado && (estado !== "abierta" || activas.has(a.regla)));
  const porModulo = new Map<string, Alerta[]>();
  for (const a of visibles) porModulo.set(a.modulo, [...(porModulo.get(a.modulo) ?? []), a]);
  const ultima = todas.reduce<string | null>((m, a) => (!m || a.vista_en > m ? a.vista_en : m), null);
  const nombreRegla = new Map(REGLAS.map((r) => [r.clave, r.nombre]));
  const base = `/p/${p.codigo}`;
  const ruta = `${base}/alertas${estado !== "abierta" ? `?estado=${estado}` : ""}`;
  const enlace = (r: Referencia) =>
    r.tipo === "unidad" ? `${base}/unidades/${r.id}` : r.tipo === "entrevista" ? `${base}/entrevistas/${r.id}` : r.tipo === "cargo" ? `${base}/cargos/${r.id}` : r.tipo === "tabla" ? `${base}/dotacion#t-${r.id}` : r.tipo === "proceso" ? `${base}/procesos?ver=${r.id}` : r.tipo === "fuente_procesos" ? `${base}/procesos#f-${r.id}` : r.tipo === "comite" ? `${base}/gobierno#c-${r.id}` : r.tipo === "aprobacion" ? `${base}/gobierno#aprobaciones` : r.tipo === "registro" ? `${base}/${r.id.replace("/", "#r-")}` : r.tipo === "fuente_registros" ? `${base}/${r.id.replace("/", "#f-")}` : r.tipo === "entregable" ? `${base}/informe/${r.id}` : r.tipo === "bloque" ? `${base}/informe/${r.id.replace("/", "#b-")}` : r.tipo === "hallazgo" ? `${base}/hallazgos/${r.id}` : `${base}/unidades#pendientes`;

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 className="font-display text-lg font-semibold">Alertas del motor de cruces</h2>
          <p className="max-w-3xl text-sm text-muted">
            Reglas que comparan las fuentes del proyecto y avisan de inconsistencias. Cada alerta se revisa: se descarta con un motivo o se convierte en hallazgo,
            completando su cita. Si el caso deja de darse, se resuelve sola.
          </p>
        </div>
        <form action={evaluarAhora} className="flex items-center gap-3">
          <input type="hidden" name="ruta" value={ruta} />
          <input type="hidden" name="proyecto_id" value={p.id} />
          {ultima && <span className="text-xs text-muted">Última evaluación: {fechaCorta(diaCaracas(ultima))}</span>}
          <button className="btn">Evaluar ahora</button>
        </form>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {Object.entries(ESTADOS).map(([k, v]) => (
          <Link key={k} href={`${base}/alertas${k === "abierta" ? "" : `?estado=${k}`}`} className={`rounded-[10px] ${k === estado ? "ring-2 ring-accent" : ""}`}>
            <Kpi valor={todas.filter((a) => a.estado === k && (k !== "abierta" || activas.has(a.regla))).length} etiqueta={v.label} />
          </Link>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-6">
          {!visibles.length && (
            <div className="card p-5 text-sm text-muted">
              {estado === "abierta" ? (todas.length ? "No hay alertas abiertas." : "Todavía no se han evaluado las reglas en este proyecto. Pulsa «Evaluar ahora».") : `No hay alertas ${ESTADOS[estado].label.toLowerCase()}.`}
            </div>
          )}
          {[...porModulo.entries()].map(([modulo, lista]) => (
            <Seccion key={modulo} titulo={`${modulo} (${lista.length})`}>
              <div className="flex flex-col gap-3">
                {lista.map((a) => (
                  <article key={a.id} id={`a-${a.id}`} className="card flex flex-col gap-2 p-4" style={{ borderLeft: `3px solid var(--${ESTADOS[a.estado].tono === "muted" ? "line" : ESTADOS[a.estado].tono})` }}>
                    <div className="flex flex-wrap items-center gap-2">
                      <Chip>{nombreRegla.get(a.regla) ?? a.regla}</Chip>
                      <span className="text-xs text-muted">desde {fechaCorta(diaCaracas(a.detectada_en))}</span>
                    </div>
                    <h3 className="font-medium">{a.titulo}</h3>
                    {a.detalle && <p className="text-sm text-muted">{a.detalle}</p>}
                    {!!a.referencias?.length && (
                      <div className="flex flex-wrap gap-1.5">
                        {a.referencias.map((r, i) => (
                          <Link key={`${r.id}-${i}`} href={enlace(r)} className="chip block max-w-full truncate bg-surface-2 text-fg hover:text-accent" title={r.etiqueta}>{r.etiqueta}</Link>
                        ))}
                      </div>
                    )}
                    {a.estado === "descartada" && a.motivo && <p className="text-sm"><span className="text-muted">Motivo:</span> {a.motivo}</p>}
                    {a.estado === "convertida" && a.hallazgo_id && <Link href={`${base}/hallazgos/${a.hallazgo_id}`} className="text-sm text-accent">Ver el hallazgo →</Link>}
                    {a.estado === "abierta" ? (
                      <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
                        <Link href={`${base}/hallazgos?alerta=${a.id}#nuevo`} className="btn-ghost py-1">Convertir en hallazgo</Link>
                        <Link href={`${base}/dudas?${new URLSearchParams({ pregunta: `¿Cómo se resuelve? ${a.titulo}`.slice(0, 900), contexto: (a.detalle ?? "").slice(0, 1500), modulo: a.modulo, enlace: `/alertas#a-${a.id}` }).toString()}#registrar`} className="btn-ghost py-1">Registrar como duda</Link>
                        <form action={descartarAlerta} className="flex min-w-0 flex-1 gap-2">
                          <input type="hidden" name="ruta" value={ruta} />
                          <input type="hidden" name="id" value={a.id} />
                          <input name="motivo" required minLength={3} maxLength={1000} className="input min-w-0 flex-1 py-1 text-sm" placeholder="Motivo para descartar" aria-label="Motivo para descartar" />
                          <button className="btn-ghost py-1">Descartar</button>
                        </form>
                      </div>
                    ) : a.estado !== "resuelta" && (
                      <form action={reabrirAlerta} className="border-t border-line pt-2">
                        <input type="hidden" name="ruta" value={ruta} />
                        <input type="hidden" name="id" value={a.id} />
                        <button className="text-xs text-muted hover:text-accent">Reabrir</button>
                      </form>
                    )}
                  </article>
                ))}
              </div>
            </Seccion>
          ))}
        </div>

        <aside className="flex flex-col gap-4">
          <form action={guardarReglas} className="card flex flex-col gap-3 p-5">
            <input type="hidden" name="ruta" value={ruta} />
            <input type="hidden" name="proyecto_id" value={p.id} />
            <h3 className="font-display font-semibold">Reglas de este proyecto</h3>
            <p className="text-xs text-muted">{esPm ? "Activa las que apliquen y ajusta su umbral. Se guardan en la configuración del proyecto y se copian a otro proyecto con «Copiar de otro proyecto»." : "Solo la PM o el socio cambian las reglas."}</p>
            {REGLAS.map((r) => (
              <fieldset key={r.clave} className="flex flex-col gap-1.5 border-t border-line pt-3" disabled={!esPm}>
                <label className="flex items-start gap-2 text-sm">
                  <input type="checkbox" name={`activa_${r.clave}`} defaultChecked={cfg[r.clave].activa} className="mt-1" />
                  <span><span className="font-medium">{r.nombre}</span> <span className="text-xs text-muted">· {r.modulo}</span><br /><span className="text-xs text-muted">{r.descripcion}</span></span>
                </label>
                {r.umbral && (
                  <label className="ml-6 flex items-center gap-2 text-xs text-muted">
                    {r.umbral.etiqueta}
                    <input type="number" name={`umbral_${r.clave}`} defaultValue={cfg[r.clave].umbral} min={r.umbral.min} max={r.umbral.max} step={r.umbral.paso} className="input w-20 py-1 font-mono" />
                  </label>
                )}
              </fieldset>
            ))}
            {esPm && <button className="btn self-start">Guardar reglas</button>}
          </form>
        </aside>
      </div>
    </>
  );
}
