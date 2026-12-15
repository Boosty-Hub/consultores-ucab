import Link from "next/link";
import { Modal } from "@/components/Modal";
import { Aviso } from "@/components/Aviso";
import { Chip, Kpi } from "@/components/ui";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { perfilActual } from "@/lib/sesion";
import { crearDuda, reasignarDuda, responderDuda } from "./actions";

type Duda = { id: string; codigo: string; pregunta: string; contexto: string | null; modulo: string | null; enlace: string | null; opciones: { texto: string }[]; decide: "equipo" | "comite_cliente"; asignada_a: string | null; estado: "abierta" | "resuelta" | "descartada"; resolucion: string | null; resuelta_por: string | null; resuelta_en: string | null; creado_por: string | null; creado_en: string };
const ESTADO = { abierta: { label: "Abierta", tono: "warn" }, resuelta: { label: "Respondida", tono: "ok" }, descartada: { label: "Descartada", tono: "muted" } } as const;

export default async function Dudas({ params, searchParams }: PageProps<"/p/[codigo]/dudas">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const [rol, yo] = await Promise.all([rolEnProyecto(p.id), perfilActual()]);
  const s = await supa();
  const [{ data: ds }, { data: perfiles }] = await Promise.all([
    s.schema("org").from("decision_pendiente").select("id, codigo, pregunta, contexto, modulo, enlace, opciones, decide, asignada_a, estado, resolucion, resuelta_por, resuelta_en, creado_por, creado_en").eq("proyecto_id", p.id).order("numero"),
    s.schema("core").from("perfil").select("id, nombre, tipo, activo").eq("tipo", "equipo").eq("activo", true).order("nombre"),
  ]);
  const dudas = (ds ?? []) as Duda[];
  const nombre = new Map((perfiles ?? []).map((x) => [x.id as string, x.nombre as string]));
  const ruta = `/p/${p.codigo}/dudas`;
  const edita = rol !== "coordinacion";
  const ver = typeof sp.ver === "string" ? sp.ver : "abiertas";
  const lista = dudas.filter((d) => (ver === "mias" ? d.asignada_a === yo?.id && d.estado === "abierta" : ver === "todas" ? true : d.estado === "abierta"));
  const abiertas = dudas.filter((d) => d.estado === "abierta");
  const oculto = (k: string, v: string) => <input type="hidden" name={k} value={v} />;
  // Prellenado desde una alerta u otra pantalla: ?pregunta=…&enlace=…&modulo=…
  const pre = { pregunta: typeof sp.pregunta === "string" ? sp.pregunta : "", enlace: typeof sp.enlace === "string" ? sp.enlace : "", modulo: typeof sp.modulo === "string" ? sp.modulo : "", contexto: typeof sp.contexto === "string" ? sp.contexto : "" };

  return (
    <>
      <Aviso ok={sp.ok} error={sp.error} />
      <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="flex max-w-3xl flex-col gap-1">
        <h2 className="font-display text-lg font-semibold">Dudas y decisiones pendientes</h2>
        <p className="text-sm text-muted">
          Lo que el equipo no puede cerrar solo con la evidencia: criterios, confirmaciones con el cliente o decisiones de diseño. Cada duda tiene a quién le toca, el contexto
          y el enlace a donde se ve el dato. Al responderla queda la decisión registrada.
        </p>
      </div>
        {edita && (
          <Modal boton="Registrar una duda" titulo="Registrar una duda" abierto={!!pre.pregunta || !!sp.nueva}>
          <form action={crearDuda} className="flex flex-col gap-3 text-sm">
            {oculto("ruta", ruta)}{oculto("proyecto_id", p.id)}
            <label className="flex flex-col gap-1 text-xs text-muted">Pregunta<textarea name="pregunta" required minLength={10} defaultValue={pre.pregunta} className="input min-h-16" /></label>
            <label className="flex flex-col gap-1 text-xs text-muted">Contexto (qué se sabe, de dónde sale)<textarea name="contexto" defaultValue={pre.contexto} className="input min-h-20" /></label>
            <label className="flex flex-col gap-1 text-xs text-muted">Opciones (una por línea, opcional)<textarea name="opciones" className="input min-h-14" /></label>
            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1 text-xs text-muted">Módulo<input name="modulo" defaultValue={pre.modulo} className="input w-44" placeholder="Indicadores" /></label>
              <label className="flex flex-col gap-1 text-xs text-muted">Dónde se ve (ruta del proyecto)<input name="enlace" defaultValue={pre.enlace} className="input w-56" placeholder="/indicadores" /></label>
              <label className="flex flex-col gap-1 text-xs text-muted">Quién decide<select name="decide" className="input"><option value="equipo">El equipo</option><option value="comite_cliente">El cliente</option></select></label>
              <label className="flex flex-col gap-1 text-xs text-muted">Para<select name="asignada_a" className="input" defaultValue=""><option value="">sin asignar</option>{(perfiles ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select></label>
            </div>
            <button className="btn self-start">Registrar</button>
          </form>
          </Modal>
        )}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Kpi valor={abiertas.length} etiqueta="Abiertas" />
        <Kpi valor={abiertas.filter((d) => d.asignada_a === yo?.id).length} etiqueta="Asignadas a ti" />
        <Kpi valor={abiertas.filter((d) => d.decide === "comite_cliente").length} etiqueta="Las decide el cliente" />
        <Kpi valor={dudas.filter((d) => d.estado === "resuelta").length} etiqueta="Respondidas" />
      </div>

      <div className="flex flex-wrap gap-2 text-sm">
        {[["abiertas", "Abiertas"], ["mias", "Asignadas a mí"], ["todas", "Todas"]].map(([k, l]) => <Link key={k} href={`${ruta}?ver=${k}`} className={ver === k ? "btn py-1" : "btn-ghost py-1"}>{l}</Link>)}
      </div>

      <div className="flex flex-col gap-3">
        {lista.map((d) => (
          <article key={d.id} id={`d-${d.id}`} className="card flex flex-col gap-2 p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-muted">{d.codigo}</span>
              <Chip tono={ESTADO[d.estado].tono}>{ESTADO[d.estado].label}</Chip>
              {d.modulo && <Chip>{d.modulo}</Chip>}
              <Chip tono={d.decide === "comite_cliente" ? "info" : "muted"}>{d.decide === "comite_cliente" ? "Decide el cliente" : "Decide el equipo"}</Chip>
              <span className="text-xs text-muted">Para: <b className={d.asignada_a === yo?.id ? "text-accent" : ""}>{d.asignada_a ? nombre.get(d.asignada_a) ?? "—" : "sin asignar"}</b> · {fechaCorta(diaCaracas(d.creado_en))}{d.creado_por && nombre.get(d.creado_por) ? ` · la registró ${nombre.get(d.creado_por)}` : ""}</span>
            </div>
            <p className="font-medium">{d.pregunta}</p>
            {d.contexto && <p className="whitespace-pre-line text-muted">{d.contexto}</p>}
            {d.opciones.length > 0 && <ul className="list-disc pl-5 text-muted">{d.opciones.map((o, i) => <li key={i}>{o.texto}</li>)}</ul>}
            {d.enlace && <Link className="self-start text-xs text-accent" href={`/p/${p.codigo}${d.enlace}`}>Ver el dato →</Link>}
            {d.estado !== "abierta" && (
              <div className="rounded-md bg-surface-2 p-3">
                <span className="text-xs text-muted">{d.estado === "resuelta" ? "Respuesta" : "Motivo"}{d.resuelta_por && nombre.get(d.resuelta_por) ? ` de ${nombre.get(d.resuelta_por)}` : ""}{d.resuelta_en ? ` · ${fechaCorta(diaCaracas(d.resuelta_en))}` : ""}</span>
                <p className="whitespace-pre-line">{d.resolucion ?? "—"}</p>
              </div>
            )}
            {edita && (d.estado === "abierta" ? (
              <div className="flex flex-col gap-2 border-t border-line pt-2">
                <form action={responderDuda} className="flex flex-col gap-2">
                  {oculto("ruta", `${ruta}?ver=${ver}`)}{oculto("id", d.id)}
                  <textarea name="resolucion" className="input min-h-20" placeholder="Respuesta o decisión tomada" aria-label={`Respuesta a ${d.codigo}`} />
                  <div className="flex flex-wrap gap-2">
                    <button name="accion" value="resolver" className="btn py-1 text-xs">Responder</button>
                    <button name="accion" value="descartar" className="btn-ghost py-1 text-xs">Descartar (ya no aplica)</button>
                  </div>
                </form>
                <form action={reasignarDuda} className="flex flex-wrap items-center gap-2 text-xs text-muted">
                  {oculto("ruta", `${ruta}?ver=${ver}`)}{oculto("id", d.id)}
                  Pasársela a
                  <select name="asignada_a" defaultValue={d.asignada_a ?? ""} className="input py-1 text-xs" aria-label={`Asignar ${d.codigo}`}><option value="">sin asignar</option>{(perfiles ?? []).map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}</select>
                  <button className="btn-ghost py-1 text-xs">Reasignar</button>
                </form>
              </div>
            ) : (
              <form action={responderDuda}>{oculto("ruta", `${ruta}?ver=${ver}`)}{oculto("id", d.id)}<button name="accion" value="reabrir" className="text-xs text-muted hover:text-accent">Reabrir</button></form>
            ))}
          </article>
        ))}
        {!lista.length && <div className="card p-5 text-sm text-muted">{ver === "mias" ? "No tienes dudas abiertas asignadas." : "No hay dudas en esta vista."}</div>}
      </div>

    </>
  );
}
