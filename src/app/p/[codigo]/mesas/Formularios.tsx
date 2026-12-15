"use client";
import { useState } from "react";
import { CLASES_DECISION, ESTADOS_DECISION, TIPOS_VISTA, type Decision, type TipoVista } from "@/lib/mesas";
import { agregarVista, crearDecision, editarDecision, registrarResultado } from "./actions";

type Ocultos = Record<string, string>;
type Esc = { id: string; codigo: string; nombre: string; estado: string };
type Hall = { id: string; codigo: string; titulo: string };

const Ocultos = ({ v }: { v: Ocultos }) => <>{Object.entries(v).map(([k, x]) => <input key={k} type="hidden" name={k} value={x} />)}</>;
const etiqueta = "flex flex-col gap-1 text-xs text-muted";

/** Alta o edición de una decisión, acuerdo, acción o pendiente. */
export function FormDecision({ ocultos, d, escenarios, hallazgos, enlazados = [], mesa, conGuion = false }: {
  ocultos: Ocultos; d?: Decision; escenarios: Esc[]; hallazgos: Hall[]; enlazados?: string[]; mesa?: string | null; conGuion?: boolean;
}) {
  const [clase, setClase] = useState(d?.clase ?? "decision");
  const ops = [...(d?.opciones ?? []), {}, {}, {}, {}].slice(0, 4) as { texto?: string; pros?: string; contras?: string; escenario_id?: string | null }[];
  return (
    <form action={d ? editarDecision : crearDecision} className="flex flex-col gap-3 text-sm">
      <Ocultos v={{ ...ocultos, ...(d ? { decision_id: d.id } : {}), ...(mesa ? { mesa_id: mesa } : {}) }} />
      <input type="hidden" name="hallazgos_presentes" value="1" />
      <div className="grid gap-3 sm:grid-cols-[12rem_minmax(0,1fr)]">
        <label className={etiqueta}>Qué es
          <select name="clase" value={clase} onChange={(e) => setClase(e.target.value)} className="input">
            {Object.entries(CLASES_DECISION).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </select>
        </label>
        <label className={etiqueta}>Tema (opcional)<input name="tema" maxLength={200} defaultValue={d?.tema ?? ""} className="input" placeholder="Ubicación de la fábrica de software" /></label>
      </div>
      <p className="-mt-1 text-xs text-muted">{CLASES_DECISION[clase].nota}.</p>
      <label className={etiqueta}>{clase === "decision" ? "Pregunta de decisión" : "Texto"}
        <textarea name="pregunta" required minLength={5} maxLength={1000} rows={2} defaultValue={d?.pregunta ?? ""} className="input" placeholder={clase === "decision" ? "¿Dónde se ubica la fábrica de software?" : ""} />
      </label>
      <label className={etiqueta}>Contexto (opcional)<textarea name="contexto" maxLength={4000} rows={2} defaultValue={d?.contexto ?? ""} className="input" /></label>
      {clase === "decision" && (
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-1 text-xs font-medium text-muted">Opciones (al menos dos). Cada una puede apuntar al escenario que la representa.</legend>
          {ops.map((o, i) => (
            <div key={i} className="grid gap-2 rounded-md border border-line p-3 sm:grid-cols-2">
              <label className={`${etiqueta} sm:col-span-2`}>Opción {String.fromCharCode(65 + i)}<input name={`op${i}_texto`} defaultValue={o.texto ?? ""} maxLength={300} className="input" required={i < 2} /></label>
              <label className={etiqueta}>A favor<input name={`op${i}_pros`} defaultValue={o.pros ?? ""} maxLength={500} className="input" /></label>
              <label className={etiqueta}>En contra<input name={`op${i}_contras`} defaultValue={o.contras ?? ""} maxLength={500} className="input" /></label>
              <label className={`${etiqueta} sm:col-span-2`}>Escenario
                <select name={`op${i}_escenario`} defaultValue={o.escenario_id ?? ""} className="input">
                  <option value="">Ninguno</option>
                  {escenarios.map((e) => <option key={e.id} value={e.id}>{e.codigo} · {e.nombre}{e.estado !== "congelado" ? ` (${e.estado === "en_revision" ? "en revisión" : e.estado})` : ""}</option>)}
                </select>
              </label>
            </div>
          ))}
          <label className={etiqueta}>Recomendación del equipo y su criterio<textarea name="recomendacion" maxLength={2000} rows={2} defaultValue={d?.recomendacion ?? ""} className="input" /></label>
        </fieldset>
      )}
      {clase === "accion" && (
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={etiqueta}>Responsable (rol)<input name="responsable" maxLength={200} defaultValue={d?.responsable ?? ""} className="input" placeholder="Gerencia de Talento" /></label>
          <label className={etiqueta}>Fecha compromiso<input type="date" name="vence" defaultValue={d?.vence ?? ""} className="input" /></label>
        </div>
      )}
      {hallazgos.length > 0 ? (
        <details className="text-sm" open={enlazados.length > 0}>
          <summary className="cursor-pointer text-xs font-medium text-muted">Hallazgos que la motivan ({enlazados.length})</summary>
          <div className="mt-2 flex max-h-48 flex-col gap-1 overflow-y-auto">
            {hallazgos.map((h) => <label key={h.id} className="flex items-start gap-2"><input type="checkbox" name="hallazgos" value={h.id} defaultChecked={enlazados.includes(h.id)} className="mt-1" /><span><span className="font-mono text-xs text-accent">{h.codigo}</span> {h.titulo}</span></label>)}
          </div>
        </details>
      ) : <p className="text-xs text-muted">Cuando haya hallazgos validados se podrán enlazar aquí.</p>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sensible" defaultChecked={d?.sensible} /> Sensible (impacto en dotación)</label>
      {conGuion && clase === "decision" && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="al_guion" defaultChecked /> Agregarla al guion de la mesa</label>}
      <button className="btn self-start">{d ? "Guardar" : "Registrar"}</button>
    </form>
  );
}

/** Lo que resolvió la mesa. */
export function FormResultado({ ocultos, d }: { ocultos: Ocultos; d: Decision }) {
  return (
    <form action={registrarResultado} className="flex flex-col gap-3 text-sm">
      <Ocultos v={{ ...ocultos, decision_id: d.id }} />
      {d.clase === "decision" && d.opciones.length > 0 && (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="mb-1 text-xs font-medium text-muted">Opción elegida</legend>
          {d.opciones.map((o, i) => <label key={i} className="flex items-start gap-2"><input type="radio" name="opcion_elegida" value={i} defaultChecked={d.opcion_elegida === i} className="mt-1" /><span><b>{String.fromCharCode(65 + i)}.</b> {o.texto}</span></label>)}
          <label className="flex items-center gap-2 text-muted"><input type="radio" name="opcion_elegida" value="" defaultChecked={d.opcion_elegida === null} /> Ninguna / otra</label>
        </fieldset>
      )}
      <label className={etiqueta}>Lo decidido<textarea name="resultado" maxLength={2000} rows={2} defaultValue={d.resultado ?? ""} className="input" /></label>
      <label className={etiqueta}>Criterio que expresó el comité<textarea name="criterio_comite" maxLength={2000} rows={2} defaultValue={d.criterio_comite ?? ""} className="input" /></label>
      <label className={etiqueta}>Estado
        <select name="estado" defaultValue={d.estado === "abierta" && d.clase !== "accion" ? "acordada" : d.estado} className="input">
          {Object.entries(ESTADOS_DECISION).filter(([k]) => (d.clase === "accion" ? ["abierta", "cumplida", "aplazada", "descartada"] : ["abierta", "acordada", "aplazada", "escala", "descartada"]).includes(k)).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </label>
      <button className="btn self-start">Registrar resultado</button>
    </form>
  );
}

/** Agregar una vista al guion de la mesa. */
export function FormVista({ ocultos, escenarios, decisiones }: { ocultos: Ocultos; escenarios: Esc[]; decisiones: { id: string; codigo: string; pregunta: string }[] }) {
  const [tipo, setTipo] = useState<TipoVista>("escenario");
  return (
    <form action={agregarVista} className="flex flex-col gap-3 text-sm">
      <Ocultos v={ocultos} />
      <label className={etiqueta}>Qué muestra
        <select name="tipo" value={tipo} onChange={(e) => setTipo(e.target.value as TipoVista)} className="input">
          {Object.entries(TIPOS_VISTA).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
      </label>
      <p className="-mt-1 text-xs text-muted">{TIPOS_VISTA[tipo].nota}.</p>
      {(tipo === "escenario" || tipo === "comparar") && (
        <label className={etiqueta}>Escenario
          <select name="escenario_id" required defaultValue="" className="input"><option value="" disabled>Elige…</option>{escenarios.map((e) => <option key={e.id} value={e.id}>{e.codigo} · {e.nombre}</option>)}</select>
        </label>
      )}
      {tipo === "comparar" && (
        <label className={etiqueta}>Frente a
          <select name="con" defaultValue="" className="input"><option value="">La estructura actual</option>{escenarios.map((e) => <option key={e.id} value={e.id}>{e.codigo} · {e.nombre}</option>)}</select>
        </label>
      )}
      {tipo === "decision" && (
        <>
          <label className={etiqueta}>Pregunta de decisión
            <select name="decision_id" required defaultValue="" className="input"><option value="" disabled>Elige…</option>{decisiones.map((d) => <option key={d.id} value={d.id}>{d.codigo} · {d.pregunta.slice(0, 90)}</option>)}</select>
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="mostrar_recomendacion" defaultChecked /> Mostrar la recomendación del equipo en la proyección</label>
        </>
      )}
      <label className={etiqueta}>Título en pantalla {tipo === "texto" ? "" : "(opcional)"}<input name="titulo" maxLength={200} className="input" /></label>
      {tipo === "texto" && <label className={etiqueta}>Contenido<textarea name="cuerpo" rows={5} maxLength={4000} className="input" placeholder="Una idea por línea" /></label>}
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_8rem]">
        <label className={etiqueta}>Nota para quien presenta (no se proyecta)<input name="nota" maxLength={1000} className="input" /></label>
        <label className={etiqueta}>Minutos<input name="minutos" type="number" min={1} max={240} className="input" /></label>
      </div>
      <button className="btn self-start">Agregar al guion</button>
    </form>
  );
}
