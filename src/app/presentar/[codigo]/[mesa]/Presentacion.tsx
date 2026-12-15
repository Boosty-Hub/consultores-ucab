"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { ESTADOS_DECISION } from "@/lib/mesas";
import { crearDecision, crearRama, registrarResultado } from "@/app/p/[codigo]/mesas/actions";

export type VistaLista = {
  id: string; titulo: string; minutos: number | null; nota: string | null; contenido: ReactNode; escenario: string | null;
  decision: { id: string; codigo: string; clase: string; estado: string; opciones: string[]; opcion_elegida: number | null; resultado: string | null; criterio_comite: string | null } | null;
};
type Props = {
  mesa: { id: string; codigo: string; titulo: string; proyecto: string; ruta: string; volver: string };
  vistas: VistaLista[]; inicial: number; proyeccion: boolean; puedeRegistrar: boolean;
  checklist: { codigo: string; pregunta: string; estado: string }[]; capturas: { codigo: string; clase: string; pregunta: string }[];
  ok: string | null; error: string | null;
  /** Hipótesis que la proyección está mostrando (solo en la proyección). */
  rama: { id: string; codigo: string; contenido: ReactNode } | null;
  ramas: { id: string; codigo: string; nombre: string; base: string; enlace: string }[];
  bases: { id: string; codigo: string; nombre: string }[];
};
type Mensaje = { v?: number; recargar?: boolean; hola?: boolean; rama?: string | null };

const reloj = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const enCampo = (t: EventTarget | null) => t instanceof HTMLElement && (["INPUT", "TEXTAREA", "SELECT"].includes(t.tagName) || t.isContentEditable);

/**
 * Modo presentación de una mesa. Dos ventanas del mismo navegador: la de quien presenta (vista, notas, temporizador,
 * siguiente, checklist y captura rápida) y la proyección (solo la vista). Se sincronizan con BroadcastChannel.
 */
export function Presentacion({ mesa, vistas, inicial, proyeccion, puedeRegistrar, checklist, capturas, ok, error, rama, ramas, bases }: Props) {
  const router = useRouter();
  const [i, setI] = useState(inicial);
  const [tiempo, setTiempo] = useState({ ahora: 0, mesa: 0, vista: 0 });
  const canal = useRef<BroadcastChannel | null>(null);
  const iRef = useRef(i);
  const [proyectada, setProyectada] = useState<string | null>(null);
  const n = vistas.length;

  const ir = useCallback((j: number, avisar = true) => {
    const k = Math.max(0, Math.min(j, n - 1));
    iRef.current = k;
    setTiempo((t) => ({ ...t, vista: Date.now() }));
    setI(k);
    const u = new URL(window.location.href);
    u.searchParams.set("v", String(k));
    u.searchParams.delete("ok"); u.searchParams.delete("error");
    window.history.replaceState(null, "", u);
    setProyectada(null);
    if (avisar) canal.current?.postMessage({ v: k } satisfies Mensaje);
  }, [n]);

  useEffect(() => {
    const c = new BroadcastChannel(`mesa-${mesa.id}`);
    canal.current = c;
    c.onmessage = (e: MessageEvent<Mensaje>) => {
      if (e.data.hola && !proyeccion) c.postMessage({ v: iRef.current } satisfies Mensaje);
      if (proyeccion && e.data.rama !== undefined) {
        const u = new URL(window.location.href);
        if (e.data.rama) u.searchParams.set("rama", e.data.rama); else u.searchParams.delete("rama");
        router.replace(`${u.pathname}${u.search}`);
        return;
      }
      if (typeof e.data.v === "number" && proyeccion) {
        if (new URL(window.location.href).searchParams.has("rama")) {
          // Salir de la hipótesis: navegar sin «rama» (sin tocar el historial a mano mientras el router navega).
          const u = new URL(window.location.href);
          u.searchParams.delete("rama"); u.searchParams.set("v", String(e.data.v));
          iRef.current = e.data.v;
          setI(e.data.v);
          router.replace(`${u.pathname}${u.search}`);
        } else ir(e.data.v, false);
      }
      if (e.data.recargar && proyeccion) router.refresh();
    };
    if (proyeccion) c.postMessage({ hola: true } satisfies Mensaje);
    else if (ok || error) c.postMessage({ recargar: true, v: iRef.current } satisfies Mensaje);
    return () => c.close();
  }, [mesa.id, proyeccion, ir, router, ok, error]);

  useEffect(() => {
    if (proyeccion) return;
    const k = `mesa-inicio-${mesa.id}`;
    const inicio = Number(sessionStorage.getItem(k)) || Date.now();
    sessionStorage.setItem(k, String(inicio));
    const t = setInterval(() => setTiempo((x) => ({ ahora: Date.now(), mesa: inicio, vista: x.vista || Date.now() })), 1000);
    return () => clearInterval(t);
  }, [mesa.id, proyeccion]);

  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (enCampo(e.target) || e.metaKey || e.ctrlKey || e.altKey) return;
      if (["ArrowRight", "PageDown", " "].includes(e.key)) { e.preventDefault(); ir(iRef.current + 1); }
      else if (["ArrowLeft", "PageUp"].includes(e.key)) { e.preventDefault(); ir(iRef.current - 1); }
      else if (e.key === "Home") ir(0);
      else if (e.key === "End") ir(n - 1);
      else if (e.key.toLowerCase() === "f" && proyeccion) void document.documentElement.requestFullscreen?.();
      else if (e.key.toLowerCase() === "r" && !proyeccion) { e.preventDefault(); document.getElementById("captura-texto")?.focus(); }
    };
    window.addEventListener("keydown", tecla);
    return () => window.removeEventListener("keydown", tecla);
  }, [ir, n, proyeccion]);

  if (!n) return <main className="p-10 text-muted">El guion de esta mesa está vacío. <Link href={mesa.volver} className="text-accent">Volver a la mesa</Link></main>;
  const v = vistas[i];

  if (proyeccion) {
    return (
      <main className="flex min-h-screen flex-col bg-bg">
        <div className="flex-1 overflow-auto p-[3vw]">{rama ? rama.contenido : v.contenido}</div>
        <footer className="flex items-center gap-3 px-[3vw] pb-3 text-xs text-muted">
          <span>{mesa.codigo} · {mesa.titulo}</span><span className="flex-1" /><span className="tabular">{rama ? `Hipótesis ${rama.codigo}` : `${i + 1} / ${n}`}</span>
          <button type="button" className="btn-ghost py-0.5 text-xs" onClick={() => void document.documentElement.requestFullscreen?.()}>Pantalla completa (F)</button>
        </footer>
      </main>
    );
  }

  const siguiente = vistas[i + 1];
  const { ahora } = tiempo;
  const enVista = ahora && tiempo.vista ? ahora - tiempo.vista : 0;
  const pasado = v.minutos ? enVista > v.minutos * 60000 : false;
  const ruta = `${mesa.ruta}?v=${i}`;
  const d = v.decision;
  const etiqueta = "flex flex-col gap-1 text-xs text-muted";

  return (
    <main className="grid min-h-screen grid-cols-1 gap-4 bg-bg p-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
      <section className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <Link href={mesa.volver} className="text-xs text-muted">← {mesa.codigo} · {mesa.titulo}</Link>
          <span className="flex-1" />
          <button type="button" className="btn-ghost py-1 text-xs" onClick={() => window.open(`${mesa.ruta}?modo=proyeccion&v=${i}`, `proyeccion-${mesa.id}`, "popup,width=1280,height=760")}>Abrir proyección</button>
        </div>
        <div className="card min-h-[60vh] overflow-auto p-6">{v.contenido}</div>
        <div className="flex items-center gap-2">
          <button type="button" className="btn-ghost" onClick={() => ir(i - 1)} disabled={i === 0} aria-label="Vista anterior">←</button>
          <span className="tabular text-sm">{i + 1} / {n}</span>
          <button type="button" className="btn" onClick={() => ir(i + 1)} disabled={i === n - 1} aria-label="Vista siguiente">→</button>
          <span className="ml-2 text-xs text-muted">Flechas para avanzar · R para registrar · en la proyección, F para pantalla completa</span>
        </div>
        <nav className="flex flex-wrap gap-1" aria-label="Guion">
          {vistas.map((x, j) => <button key={x.id} type="button" onClick={() => ir(j)} title={x.titulo} className={`rounded px-2 py-0.5 text-xs tabular ${j === i ? "bg-accent text-white" : "bg-surface-2 text-muted hover:text-fg"}`}>{j + 1}</button>)}
        </nav>
      </section>

      <aside className="flex flex-col gap-3 text-sm">
        {(ok || error) && <p role="status" className={`rounded-md p-2 text-xs ${error ? "bg-bad-soft text-bad" : "bg-ok-soft text-ok"}`}>{error ?? ok}</p>}
        <div className="card grid grid-cols-2 gap-2 p-3">
          <div className="flex flex-col"><span className="text-xs text-muted">Esta vista</span><span className={`font-display text-2xl font-semibold tabular ${pasado ? "text-bad" : ""}`}>{ahora ? reloj(enVista) : "—"}</span><span className="text-xs text-muted">{v.minutos ? `de ${v.minutos} min` : "sin tiempo asignado"}</span></div>
          <div className="flex flex-col"><span className="text-xs text-muted">Mesa</span><span className="font-display text-2xl font-semibold tabular">{ahora ? reloj(ahora - tiempo.mesa) : "—"}</span><span className="text-xs text-muted">{vistas.reduce((a, x) => a + (x.minutos ?? 0), 0) || "—"} min previstos</span></div>
        </div>
        <div className="card flex flex-col gap-1 p-3">
          <span className="text-xs font-medium text-muted">Nota (solo tú la ves)</span>
          <span className="whitespace-pre-line">{v.nota ?? <span className="text-muted">—</span>}</span>
        </div>
        <div className="card flex flex-col gap-1 p-3">
          <span className="text-xs font-medium text-muted">Siguiente</span>
          <span>{siguiente ? siguiente.titulo : <span className="text-muted">Fin del guion</span>}</span>
        </div>
        {checklist.length > 0 && (
          <div className="card flex flex-col gap-1.5 p-3">
            <span className="text-xs font-medium text-muted">Decisiones de la mesa</span>
            {checklist.map((c) => <span key={c.codigo} className="flex items-start gap-2 text-xs"><span className={c.estado === "abierta" ? "text-warn" : "text-ok"}>{c.estado === "abierta" ? "○" : "●"}</span><span><b className="font-mono">{c.codigo}</b> {c.pregunta} <span className="text-muted">· {ESTADOS_DECISION[c.estado].label}</span></span></span>)}
          </div>
        )}
        {puedeRegistrar && d && d.clase === "decision" && (
          <form key={`${d.id}-${d.estado}`} action={registrarResultado} className="card flex flex-col gap-2 p-3">
            <span className="text-xs font-medium text-muted">Resultado de {d.codigo}</span>
            <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={mesa.proyecto} /><input type="hidden" name="decision_id" value={d.id} /><input type="hidden" name="en_mesa" value="1" />
            {d.opciones.map((o, j) => <label key={j} className="flex items-start gap-2 text-xs"><input type="radio" name="opcion_elegida" value={j} defaultChecked={d.opcion_elegida === j} className="mt-0.5" /><span><b>{String.fromCharCode(65 + j)}.</b> {o}</span></label>)}
            <label className="flex items-center gap-2 text-xs text-muted"><input type="radio" name="opcion_elegida" value="" defaultChecked={d.opcion_elegida === null} /> Ninguna / otra</label>
            <textarea name="resultado" rows={2} maxLength={2000} defaultValue={d.resultado ?? ""} className="input" placeholder="Lo decidido" />
            <textarea name="criterio_comite" rows={2} maxLength={2000} defaultValue={d.criterio_comite ?? ""} className="input" placeholder="Criterio que expresó el comité" />
            <select name="estado" defaultValue={d.estado === "abierta" ? "acordada" : d.estado} className="input">
              {["abierta", "acordada", "aplazada", "escala", "descartada"].map((k) => <option key={k} value={k}>{ESTADOS_DECISION[k].label}</option>)}
            </select>
            <button className="btn self-start py-1 text-xs">Registrar resultado</button>
          </form>
        )}
        {puedeRegistrar && (
          <CapturaRapida ruta={ruta} proyecto={mesa.proyecto} mesa={mesa.id} tema={v.titulo} etiqueta={etiqueta} />
        )}
        {puedeRegistrar && (
          <div className="card flex flex-col gap-2 p-3">
            <span className="text-xs font-medium text-muted">Hipótesis en vivo (borrador de sesión)</span>
            {ramas.map((r) => (
              <div key={r.id} className="flex flex-wrap items-center gap-1.5 text-xs">
                <span className="font-mono text-accent">{r.codigo}</span><span className="min-w-0 flex-1 truncate" title={r.nombre}>{r.nombre} <span className="text-muted">· desde {r.base}</span></span>
                <a href={r.enlace} target={`hipotesis-${r.id}`} className="btn-ghost px-2 py-0.5 text-xs">Editar</a>
                {proyectada === r.id
                  ? <button type="button" className="btn px-2 py-0.5 text-xs" onClick={() => { setProyectada(null); canal.current?.postMessage({ rama: null } satisfies Mensaje); }}>Volver al guion</button>
                  : <button type="button" className="btn-ghost px-2 py-0.5 text-xs" onClick={() => { setProyectada(r.id); canal.current?.postMessage({ rama: r.id } satisfies Mensaje); }}>Proyectar</button>}
              </div>
            ))}
            <form key={v.id} action={crearRama} className="flex flex-col gap-2">
              <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={mesa.proyecto} /><input type="hidden" name="mesa_id" value={mesa.id} />
              <select name="base_id" required defaultValue={v.escenario ?? ""} className="input py-1 text-xs" aria-label="Escenario de partida">
                <option value="" disabled>Desde el escenario…</option>
                {bases.map((b) => <option key={b.id} value={b.id}>{b.codigo} · {b.nombre}</option>)}
              </select>
              <input name="nombre" maxLength={120} className="input py-1 text-xs" placeholder="Nombre (opcional)" />
              <button className="btn-ghost self-start py-0.5 text-xs">Nueva hipótesis</button>
            </form>
          </div>
        )}
        {capturas.length > 0 && (
          <div className="card flex flex-col gap-1 p-3">
            <span className="text-xs font-medium text-muted">Registrado en esta mesa ({capturas.length})</span>
            {capturas.slice(-6).map((c) => <span key={c.codigo} className="text-xs"><b className="font-mono">{c.codigo}</b> {c.pregunta}</span>)}
          </div>
        )}
      </aside>
    </main>
  );
}

function CapturaRapida({ ruta, proyecto, mesa, tema, etiqueta }: { ruta: string; proyecto: string; mesa: string; tema: string; etiqueta: string }) {
  const [clase, setClase] = useState("acuerdo");
  return (
    <form action={crearDecision} className="card flex flex-col gap-2 p-3"
      onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.requestSubmit(); } }}>
      <span className="text-xs font-medium text-muted">Captura rápida (R) · anclada a esta vista</span>
      <input type="hidden" name="ruta" value={ruta} /><input type="hidden" name="proyecto_id" value={proyecto} /><input type="hidden" name="mesa_id" value={mesa} />
      <input type="hidden" name="en_mesa" value="1" /><input type="hidden" name="tema" value={tema.slice(0, 200)} />
      <div className="flex gap-1">
        {[["acuerdo", "Acuerdo"], ["accion", "Acción"], ["pendiente", "Pendiente"]].map(([k, l]) => (
          <label key={k} className={`cursor-pointer rounded px-2 py-0.5 text-xs ${clase === k ? "bg-accent text-white" : "bg-surface-2 text-muted"}`}>
            <input type="radio" name="clase" value={k} checked={clase === k} onChange={() => setClase(k)} className="sr-only" />{l}
          </label>
        ))}
      </div>
      <textarea id="captura-texto" name="pregunta" required minLength={5} maxLength={1000} rows={3} className="input" placeholder={clase === "accion" ? "Qué se hará" : clase === "pendiente" ? "Qué quedó sin resolver o se eleva" : "Qué se acordó"} />
      {clase === "accion" && (
        <div className="grid grid-cols-2 gap-2">
          <label className={etiqueta}>Responsable (rol)<input name="responsable" maxLength={200} className="input" /></label>
          <label className={etiqueta}>Fecha<input type="date" name="vence" className="input" /></label>
        </div>
      )}
      <button className="btn self-start py-1 text-xs">Registrar (Ctrl+Enter)</button>
    </form>
  );
}
