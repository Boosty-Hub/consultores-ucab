"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { crearHallazgo } from "../../../hallazgos/actions";

export type SegmentoL = { id: number; idx: number; t: string; hablante: string; rol: string; texto: string; hallazgos: { id: string; codigo: string }[] };
type Opc = { value: string; label: string };
type Props = {
  segmentos: SegmentoL[]; roles: Record<string, string>; entrevista: { id: string; codigo: string; area_id: string | null }; proyecto: { id: string; codigo: string };
  ruta: string; dimensiones: Opc[]; tipos: Opc[]; impactos: Opc[]; areas: Opc[]; preguntas: Opc[]; esPm: boolean;
};

const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

function Resaltado({ texto, q }: { texto: string; q: string }) {
  if (q.length < 2) return <>{texto}</>;
  const n = norm(texto), k = norm(q);
  const out: React.ReactNode[] = [];
  let i = 0;
  for (let j = n.indexOf(k); j >= 0; j = n.indexOf(k, j + k.length)) {
    out.push(texto.slice(i, j), <mark key={j} className="rounded bg-warn-soft text-fg">{texto.slice(j, j + k.length)}</mark>);
    i = j + k.length;
  }
  out.push(texto.slice(i));
  return <>{out}</>;
}

export function LectorTranscripcion({ segmentos, roles, entrevista, proyecto, ruta, dimensiones, tipos, impactos, areas, preguntas, esPm }: Props) {
  const [q, setQ] = useState("");
  const [rol, setRol] = useState<string>("");
  const [soloCoinc, setSoloCoinc] = useState(true);
  const [sel, setSel] = useState<{ desde: number; hasta: number } | null>(null);
  const [formAbierto, setFormAbierto] = useState(false);
  const coincide = useMemo(() => {
    const k = norm(q.trim());
    return (x: SegmentoL) => k.length >= 2 && norm(x.texto).includes(k);
  }, [q]);
  const nCoinc = useMemo(() => segmentos.filter(coincide).length, [segmentos, coincide]);
  const visibles = segmentos.filter((x) => (!rol || x.rol === rol) && (!(q.trim().length >= 2 && soloCoinc) || coincide(x)));
  const elegidos = sel ? segmentos.filter((x) => x.idx >= sel.desde && x.idx <= sel.hasta) : [];
  const cita = elegidos.map((x) => x.texto).join(" ");
  // La base comprueba la cita contra el segmento de inicio y sus dos vecinos: con más de tres frases, se ancla por minuto (±90 s).
  const anclaSegmento = elegidos.length > 0 && elegidos.length <= 3 ? elegidos[0].id : null;

  const tocar = (x: SegmentoL, ampliar: boolean) => {
    setFormAbierto(false);
    if (ampliar && sel) setSel({ desde: Math.min(sel.desde, x.idx), hasta: Math.max(sel.hasta, x.idx) });
    else if (sel && sel.desde === x.idx && sel.hasta === x.idx) setSel(null);
    else setSel({ desde: x.idx, hasta: x.idx });
  };

  return (
    <div className="flex flex-col gap-3 pb-40">
      <div className="sticky top-[6.5rem] z-10 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface/95 p-2 text-sm backdrop-blur">
        <input className="input min-w-[12rem] flex-1" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar en la transcripción…" aria-label="Buscar en la transcripción" />
        {q.trim().length >= 2 && <span className="tabular text-xs text-muted">{nCoinc} frase(s)</span>}
        {q.trim().length >= 2 && <label className="flex items-center gap-1 text-xs text-muted"><input type="checkbox" checked={soloCoinc} onChange={(e) => setSoloCoinc(e.target.checked)} /> Solo coincidencias</label>}
        <select className="input w-auto" value={rol} onChange={(e) => setRol(e.target.value)} aria-label="Quién habla">
          <option value="">Todos los hablantes</option>
          {Object.entries(roles).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <p className="text-xs text-muted">Toca una frase para elegirla; con Mayús (o tocando otra con una ya elegida y «Ampliar»), eliges un tramo seguido. {segmentos.length} frases.</p>

      <ol className="card divide-y divide-line">
        {visibles.map((x) => {
          const elegido = !!sel && x.idx >= sel.desde && x.idx <= sel.hasta;
          return (
            <li key={x.id} id={`t-${x.idx}`} className={`flex scroll-mt-40 gap-3 px-4 py-2 text-sm ${elegido ? "bg-accent-soft" : "hover:bg-surface-2"} ${x.rol === "E" ? "" : "text-muted"}`}>
              <button type="button" className="flex min-w-0 flex-1 gap-3 text-left" onClick={(ev) => tocar(x, ev.shiftKey)} aria-pressed={elegido}>
                <span className="w-14 shrink-0 font-mono text-xs text-accent tabular">{x.t}</span>
                <span className={`w-6 shrink-0 font-mono text-xs ${x.rol === "E" ? "font-semibold text-fg" : ""}`} title={roles[x.rol] ?? x.rol}>{x.hablante}</span>
                <span className="min-w-0 flex-1"><Resaltado texto={x.texto} q={q.trim()} /></span>
              </button>
              {x.hallazgos.map((h) => <Link key={h.id} href={`/p/${proyecto.codigo}/hallazgos/${h.id}`} className="shrink-0 self-start font-mono text-xs text-accent">{h.codigo}</Link>)}
            </li>
          );
        })}
        {!visibles.length && <li className="p-5 text-sm text-muted">Ninguna frase coincide.</li>}
      </ol>

      {sel && (
        <div className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
          <div className="mx-auto flex max-h-[80vh] max-w-5xl flex-col gap-3 overflow-y-auto p-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{elegidos.length} frase(s) · {elegidos[0]?.t}{elegidos.length > 1 ? `–${elegidos[elegidos.length - 1].t}` : ""}</span>
              <span className="flex-1" />
              {!formAbierto && elegidos.length === 1 && <span className="hidden text-xs text-muted sm:inline">Mayús + clic en otra frase amplía el tramo</span>}
              <button type="button" className="btn-ghost py-1" onClick={() => { setSel(null); setFormAbierto(false); }}>Quitar selección</button>
              {!formAbierto && <button type="button" className="btn py-1" onClick={() => setFormAbierto(true)}>Crear hallazgo con esta cita</button>}
            </div>
            {!formAbierto && <p className="line-clamp-3 text-sm text-muted">«{cita}»</p>}
            {formAbierto && (
              <form action={crearHallazgo} className="grid gap-3 lg:grid-cols-2" key={`${sel.desde}-${sel.hasta}`}>
                <input type="hidden" name="ruta" value={ruta} />
                <input type="hidden" name="proyecto_id" value={proyecto.id} />
                <input type="hidden" name="codigo_proyecto" value={proyecto.codigo} />
                <input type="hidden" name="fuente_tipo" value="entrevista" />
                <input type="hidden" name="entrevista_id" value={entrevista.id} />
                <input type="hidden" name="minuto" value={elegidos[0]?.t} />
                {anclaSegmento && <input type="hidden" name="segmento_id" value={anclaSegmento} />}
                <div className="flex flex-col gap-2">
                  <input name="titulo" required minLength={5} maxLength={200} className="input" placeholder="Título corto del hallazgo" aria-label="Título" autoFocus />
                  <textarea name="enunciado" rows={3} maxLength={2000} className="input" placeholder="Enunciado: qué se observa y por qué importa" aria-label="Enunciado" />
                  <div className="grid grid-cols-2 gap-2">
                    <select name="dimension" className="input" required aria-label="Dimensión">{dimensiones.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select>
                    <select name="tipo" className="input" required aria-label="Tipo">{tipos.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select>
                    <select name="area_id" className="input" defaultValue={entrevista.area_id ?? ""} aria-label="Área"><option value="">Sin área</option>{areas.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select>
                    <select name="impacto" className="input" defaultValue="" aria-label="Impacto"><option value="">Impacto sin definir</option>{impactos.map((d) => <option key={d.value} value={d.value}>Impacto {d.label.toLowerCase()}</option>)}</select>
                  </div>
                  <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="sensible" /> Sensible (dotación o personas): no sale al cliente sin aprobación de la PM</label>
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-xs text-muted" htmlFor="cita">Cita de {entrevista.codigo} · {elegidos[0]?.t}. Puedes acortarla: usa … para omitir un tramo.</label>
                  <textarea id="cita" name="cita" required minLength={10} rows={5} className="input" defaultValue={cita} />
                  {preguntas.length > 0 && (
                    <details className="text-sm">
                      <summary className="cursor-pointer text-muted">Preguntas guía que responde</summary>
                      <div className="mt-2 flex max-h-40 flex-col gap-1 overflow-y-auto">
                        {preguntas.map((q) => <label key={q.value} className="flex items-start gap-2"><input type="checkbox" name="preguntas" value={q.value} className="mt-1" /><span>{q.label}</span></label>)}
                      </div>
                    </details>
                  )}
                  <div className="flex flex-wrap items-center gap-2">
                    <button className="btn">Agregar al banco</button>
                    <button type="button" className="btn-ghost" onClick={() => setFormAbierto(false)}>Cancelar</button>
                    {!esPm && <span className="text-xs text-muted">Entra como «propuesto»; la PM lo valida.</span>}
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
