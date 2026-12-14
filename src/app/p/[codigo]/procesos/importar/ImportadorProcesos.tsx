"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CAMPOS_PROCESO, type CampoProceso, type ConfigProcesos, type HojaProcesos, type VistaProcesos } from "@/lib/procesos-campos";
import { abrirTablaP, evaluarTrasProcesos, importarFuente, vistaPreviaP, type EntradaFuente } from "../actions";

type Doc = { id: string; titulo: string; nombre_archivo: string };
type Plantilla = { id: string; nombre: string; config: ConfigProcesos };
export type FuenteInicial = { id: string; nombre: string; origen: "tabla" | "lista"; documento_id: string | null; manda: boolean; config: Partial<ConfigProcesos> & { texto?: string } };
const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const NIV = ["macroprocesos", "procesos", "subprocesos"];

export function ImportadorProcesos({ proyectoId, codigo, tablas, documentos, inicial, hayManda }: { proyectoId: string; codigo: string; tablas: Doc[]; documentos: Doc[]; inicial: FuenteInicial | null; hayManda: boolean }) {
  const router = useRouter();
  const [modo, setModo] = useState<"tabla" | "lista">(inicial?.origen ?? "tabla");
  const [docId, setDocId] = useState<string | null>(inicial?.origen === "tabla" ? inicial.documento_id : null);
  const [hojas, setHojas] = useState<HojaProcesos[] | null>(null);
  const [hoja, setHoja] = useState("");
  const [fila, setFila] = useState("");
  const [mapeo, setMapeo] = useState<Record<number, CampoProceso | "">>({});
  const [rellenar, setRellenar] = useState(true);
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [texto, setTexto] = useState(inicial?.config.texto ?? "");
  const [docLista, setDocLista] = useState(inicial?.origen === "lista" ? inicial.documento_id ?? "" : "");
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [manda, setManda] = useState(inicial ? inicial.manda : !hayManda);
  const [guardarComo, setGuardarComo] = useState("");
  const [vista, setVista] = useState<VistaProcesos | null>(null);
  const [final, setFinal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);

  const h = hojas?.find((x) => x.nombre === hoja) ?? null;

  function aplicar(cfg: Partial<ConfigProcesos> | null, hs: HojaProcesos[]) {
    const r = hs.find((x) => x.nombre === cfg?.hoja) ?? hs.find((x) => !x.oculta && x.columnas.length) ?? hs[0];
    if (!r) return;
    setHoja(r.nombre);
    const m: Record<number, CampoProceso | ""> = {};
    for (const c of r.columnas) {
      const igual = cfg?.columnas?.find((x) => x.encabezado && norm(x.encabezado) === norm(c.encabezado)) ?? cfg?.columnas?.find((x) => x.indice === c.indice);
      m[c.indice] = cfg?.columnas ? igual?.campo ?? "" : c.sugerido;
    }
    setMapeo(m);
    if (cfg?.rellenar !== undefined) setRellenar(cfg.rellenar);
    setVista(null);
  }

  async function abrir(id: string, filaFija: number | null, cfg: Partial<ConfigProcesos> | null) {
    setDocId(id); setCargando(true); setError(null); setVista(null); setFinal(null);
    const r = await abrirTablaP(proyectoId, id, filaFija);
    setCargando(false);
    if (!r.ok) { setError(r.error); setHojas(null); return; }
    setHojas(r.hojas);
    setPlantillas(r.plantillas);
    const doc = tablas.find((d) => d.id === id);
    if (!nombre && doc) setNombre(r.previa?.nombre ?? doc.titulo);
    aplicar(cfg ?? r.previa?.config ?? null, r.hojas);
    if (r.previa && !cfg) setManda(r.previa.manda);
  }

  useEffect(() => {
    // Volver a leer una fuente tabla: se abre sola con su mapeo.
    if (inicial?.origen === "tabla" && inicial.documento_id) { const id = inicial.documento_id; const t = setTimeout(() => abrir(id, inicial.config.fila_encabezado ?? null, inicial.config), 0); return () => clearTimeout(t); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function entrada(): EntradaFuente | null {
    if (modo === "lista") return { tipo: "lista", texto };
    if (!docId || !h) return null;
    return { tipo: "tabla", documentoId: docId, cfg: { hoja: h.nombre, fila_encabezado: fila ? Number(fila) : null, rellenar, columnas: h.columnas.map((c) => ({ indice: c.indice, encabezado: c.encabezado, campo: mapeo[c.indice] ?? "" })) } };
  }

  async function previa() {
    const e = entrada(); if (!e) return;
    setCargando(true); setError(null);
    const r = await vistaPreviaP(proyectoId, e);
    setCargando(false);
    if (!r.ok) { setError(r.error); setVista(null); return; }
    setVista(r.vista);
  }

  async function importar() {
    const e = entrada(); if (!e) return;
    setCargando(true); setError(null);
    const r = await importarFuente(proyectoId, e, { nombre, documentoId: modo === "lista" ? docLista || null : docId, manda, plantilla: guardarComo });
    if (!r.ok) { setCargando(false); setError(r.error); return; }
    setFinal(`Fuente guardada: ${r.vista.niveles.map((n, i) => `${n} ${NIV[i]}`).join(", ")} (${r.guardado.nuevos} nuevos, ${r.guardado.eliminados} quitados). Dueños reconocidos: ${r.cruce.conDueno} de ${r.cruce.procesos}.${r.cruce.sinReconocer ? ` ${r.cruce.sinReconocer} nombre(s) a la bandeja de Unidades.` : ""} Evaluando las reglas de cruce…`);
    const nuevas = await evaluarTrasProcesos(proyectoId);
    setCargando(false);
    setFinal((f) => `${f?.replace(" Evaluando las reglas de cruce…", "")} ${nuevas ? `${nuevas} alerta(s) nueva(s).` : ""}`);
    router.refresh();
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex gap-2 text-sm">
        {(["tabla", "lista"] as const).map((m) => (
          <button key={m} type="button" onClick={() => { setModo(m); setVista(null); setError(null); }} className={modo === m ? "btn" : "btn-ghost"}>{m === "tabla" ? "Desde una tabla (Excel o CSV)" : "Pegar una lista (mapa en PDF, presentación…)"}</button>
        ))}
      </div>

      {modo === "tabla" ? (
        <div className="card flex flex-col gap-3 p-4">
          <b className="text-sm">1. Archivo</b>
          {tablas.length ? (
            <select className="input max-w-xl" value={docId ?? ""} onChange={(e) => e.target.value && abrir(e.target.value, null, null)} aria-label="Documento">
              <option value="">Elige el archivo…</option>
              {tablas.map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}
            </select>
          ) : <p className="text-sm text-muted">No hay tablas en Documentos. Sube el inventario en .xlsx o .csv.</p>}
          {hojas && (
            <>
              <div className="flex flex-wrap items-end gap-3 text-sm">
                <label className="flex flex-col gap-1 text-xs text-muted">Hoja
                  <select className="input" value={hoja} onChange={(e) => aplicar({ hoja: e.target.value }, hojas)}>{hojas.map((x) => <option key={x.nombre} value={x.nombre}>{x.nombre}{x.oculta ? " (oculta)" : ""} · {x.filas} filas</option>)}</select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted">Fila de encabezados
                  <span className="flex gap-2"><input className="input w-20" value={fila} placeholder={String(h?.filaEncabezado ?? "")} onChange={(e) => setFila(e.target.value.replace(/\D/g, ""))} /><button type="button" className="btn-ghost py-1 text-xs" onClick={() => docId && abrir(docId, fila ? Number(fila) : null, { hoja, rellenar, columnas: h?.columnas.map((c) => ({ indice: c.indice, encabezado: c.encabezado, campo: mapeo[c.indice] ?? "" })) })}>Releer encabezados</button></span>
                </label>
                {plantillas.length > 0 && (
                  <label className="flex flex-col gap-1 text-xs text-muted">Plantilla guardada
                    <select className="input" defaultValue="" onChange={(e) => { const pl = plantillas.find((x) => x.id === e.target.value); if (pl) aplicar({ ...pl.config, hoja }, hojas); }}>
                      <option value="">—</option>{plantillas.map((x) => <option key={x.id} value={x.id}>{x.nombre}</option>)}
                    </select>
                  </label>
                )}
              </div>
              <b className="text-sm">2. Qué es cada columna</b>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="text-left text-xs text-muted"><tr className="border-b border-line"><th className="px-2 py-1">Columna</th><th className="px-2 py-1">Ejemplos</th><th className="px-2 py-1">Es…</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {h?.columnas.map((c) => (
                      <tr key={c.indice}>
                        <td className="px-2 py-1">{c.encabezado || <span className="text-muted">(sin encabezado, columna {c.indice + 1})</span>}</td>
                        <td className="max-w-md truncate px-2 py-1 text-xs text-muted">{c.muestra.join(" · ")}</td>
                        <td className="px-2 py-1">
                          <select className="input" value={mapeo[c.indice] ?? ""} onChange={(e) => { setMapeo({ ...mapeo, [c.indice]: e.target.value as CampoProceso | "" }); setVista(null); }}>
                            <option value="">(no usar)</option>{CAMPOS_PROCESO.map((x) => <option key={x.clave} value={x.clave}>{x.nombre}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rellenar} onChange={(e) => { setRellenar(e.target.checked); setVista(null); }} /> Las celdas vacías (o combinadas) de macroproceso y proceso toman el valor de arriba</label>
              <label className="flex flex-col gap-1 text-xs text-muted">Guardar este mapeo como plantilla (opcional)<input className="input max-w-sm" value={guardarComo} onChange={(e) => setGuardarComo(e.target.value)} placeholder="Por ejemplo: Inventario de procesos" /></label>
            </>
          )}
        </div>
      ) : (
        <div className="card flex flex-col gap-3 p-4">
          <b className="text-sm">1. Lista</b>
          <p className="text-xs text-muted">Una línea por elemento, con la ruta separada por «&gt;»: <code>Macroproceso &gt; Proceso &gt; Subproceso | tipo | dueño | ejecutor</code>. Tipo, dueño y ejecutor son opcionales. Una línea con solo el macroproceso también vale.</p>
          <textarea className="input min-h-64 font-mono text-xs" value={texto} onChange={(e) => { setTexto(e.target.value); setVista(null); }} placeholder={"Gestión Financiera > Gestión Contable > Cierre mensual | Medular | Gerencia de Contabilidad\nGestión Financiera > Gestión de Tesorería"} />
          <label className="flex flex-col gap-1 text-xs text-muted">Documento del que sale (opcional)
            <select className="input max-w-xl" value={docLista} onChange={(e) => setDocLista(e.target.value)}><option value="">—</option>{documentos.map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}</select>
          </label>
        </div>
      )}

      <div className="card flex flex-col gap-3 p-4">
        <b className="text-sm">{modo === "tabla" ? "3" : "2"}. Fuente</b>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-xs text-muted">Nombre de la fuente<input className="input w-96 max-w-full" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="Inventario de procesos 2026" /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={manda} onChange={(e) => setManda(e.target.checked)} /> Es la fuente que manda (la base de la matriz)</label>
        </div>
        <p className="text-xs text-muted">Si ya hay una fuente con ese nombre, se reemplaza: lo que sigue igual conserva lo decidido en la matriz.</p>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" disabled={cargando || (modo === "tabla" ? !h : !texto.trim())} onClick={previa}>Vista previa</button>
          <button type="button" className="btn" disabled={cargando || !vista || nombre.trim().length < 2} onClick={importar}>Importar</button>
        </div>
        {cargando && <p className="text-sm text-muted">Trabajando…</p>}
        {error && <p className="text-sm text-bad">{error}</p>}
        {final && <p className="text-sm text-ok">{final} <Link className="text-accent" href={`/p/${codigo}/procesos`}>Ver procesos</Link></p>}
      </div>

      {vista && (
        <div className="card flex flex-col gap-3 p-4 text-sm">
          <b>Vista previa</b>
          <p>{vista.niveles.map((n, i) => `${n} ${NIV[i]}`).join(" · ")}{vista.repetidos ? ` · ${vista.repetidos} línea(s) repetida(s), se toman una vez` : ""}{vista.saltadas ? ` · ${vista.saltadas} fila(s) saltada(s)` : ""}</p>
          {vista.control.some((c) => c !== null) && (
            <p className={vista.control.every((c, i) => c === null || c === vista.niveles[i]) ? "text-ok" : "text-warn"}>
              El archivo declara {vista.control.map((c, i) => (c === null ? null : `${c} ${NIV[i]}`)).filter(Boolean).join(", ")}
              {vista.control.every((c, i) => c === null || c === vista.niveles[i]) ? ": cuadra con lo leído." : ": no cuadra con lo leído, revisa el mapeo."}
            </p>
          )}
          <p>Dueños reconocidos en la estructura: <b>{vista.duenos.reconocidos}</b>{vista.duenos.sinReconocer.length ? <> · sin reconocer (irán a la bandeja): <span className="text-warn">{vista.duenos.sinReconocer.map((x) => `${x.texto} (${x.veces})`).join(", ")}</span></> : ""}</p>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-muted"><tr className="border-b border-line"><th className="px-2 py-1">Elemento</th><th className="px-2 py-1">Tipo</th><th className="px-2 py-1">Dueño</th><th className="px-2 py-1">En la estructura</th></tr></thead>
              <tbody className="divide-y divide-line">{vista.muestra.map((m, i) => <tr key={i}><td className="px-2 py-1">{m.ruta}</td><td className="px-2 py-1">{m.tipo ?? "—"}</td><td className="px-2 py-1">{m.dueno ?? "—"}</td><td className={`px-2 py-1 ${m.dueno && !m.unidad ? "text-warn" : ""}`}>{m.unidad ?? (m.dueno ? "no reconocido" : "—")}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
