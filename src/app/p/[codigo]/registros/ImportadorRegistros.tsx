"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ENTIDADES, type ConfigRegistros, type Entidad, type HojaR, type VistaR } from "@/lib/registros-campos";
import { abrirTablaR, evaluarTrasR, importarR, vistaPreviaR, type EntradaRegistros } from "./actions";

type Doc = { id: string; titulo: string; nombre_archivo: string };
type Plantilla = { id: string; nombre: string; config: ConfigRegistros };
export type FuenteInicialR = { id: string; nombre: string; origen: "tabla" | "lista"; documento_id: string | null; config: Partial<ConfigRegistros> & { texto?: string }; parametros: Record<string, number> };
const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const num = (n: number) => n.toLocaleString("es-VE", { maximumFractionDigits: 2 });

/** Importador común de registros de gestión: una tabla con mapeo de columnas o una lista pegada. */
export function ImportadorRegistros({ proyectoId, codigo, entidad, tablas, documentos, inicial }: { proyectoId: string; codigo: string; entidad: Entidad; tablas: Doc[]; documentos: Doc[]; inicial: FuenteInicialR | null }) {
  const def = ENTIDADES[entidad];
  const router = useRouter();
  const [modo, setModo] = useState<"tabla" | "lista">(inicial?.origen ?? (tablas.length ? "tabla" : "lista"));
  const [docId, setDocId] = useState<string | null>(inicial?.origen === "tabla" ? inicial.documento_id : null);
  const [hojas, setHojas] = useState<HojaR[] | null>(null);
  const [hoja, setHoja] = useState("");
  const [fila, setFila] = useState("");
  const [mapeo, setMapeo] = useState<Record<number, string>>({});
  const [fijos, setFijos] = useState<Record<string, string>>(inicial?.config.fijos ?? {});
  const [rellenar, setRellenar] = useState(inicial?.config.rellenar ?? false);
  const [subtot, setSubtot] = useState(inicial?.config.subtotales ?? false);
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [texto, setTexto] = useState(inicial?.config.texto ?? "");
  const [docLista, setDocLista] = useState(inicial?.origen === "lista" ? inicial.documento_id ?? "" : "");
  const [nombre, setNombre] = useState(inicial?.nombre ?? "");
  const [parametros, setParametros] = useState<Record<string, string>>(Object.fromEntries((def.parametros ?? []).map((p) => [p.clave, String(inicial?.parametros?.[p.clave] ?? p.defecto ?? "")])));
  const [guardarComo, setGuardarComo] = useState("");
  const [vista, setVista] = useState<VistaR | null>(null);
  const [final, setFinal] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const h = hojas?.find((x) => x.nombre === hoja) ?? null;
  const camposFijables = def.campos.filter((c) => ["texto", "anio", "fecha"].includes(c.tipo) && !["nombre", "codigo"].includes(c.destino));

  function aplicar(cfg: Partial<ConfigRegistros> | null, hs: HojaR[]) {
    const r = hs.find((x) => x.nombre === cfg?.hoja) ?? hs.find((x) => !x.oculta && x.columnas.length) ?? hs[0];
    if (!r) return;
    setHoja(r.nombre);
    const m: Record<number, string> = {};
    for (const c of r.columnas) {
      const igual = cfg?.columnas?.find((x) => x.encabezado && norm(x.encabezado) === norm(c.encabezado)) ?? cfg?.columnas?.find((x) => x.indice === c.indice);
      m[c.indice] = cfg?.columnas ? igual?.campo ?? "" : c.sugerido;
    }
    setMapeo(m);
    if (cfg?.rellenar !== undefined) setRellenar(cfg.rellenar);
    if (cfg?.subtotales !== undefined) setSubtot(cfg.subtotales);
    if (cfg?.fijos) setFijos(cfg.fijos);
    setVista(null);
  }

  async function abrir(id: string, filaFija: number | null, cfg: Partial<ConfigRegistros> | null) {
    setDocId(id); setCargando(true); setError(null); setVista(null); setFinal(null);
    const r = await abrirTablaR(proyectoId, entidad, id, filaFija);
    setCargando(false);
    if (!r.ok) { setError(r.error); setHojas(null); return; }
    setHojas(r.hojas);
    setPlantillas(r.plantillas);
    const doc = tablas.find((d) => d.id === id);
    if (!nombre && doc) setNombre(r.previa?.nombre ?? doc.titulo);
    if (r.previa?.parametros) setParametros((p) => ({ ...p, ...Object.fromEntries(Object.entries(r.previa!.parametros).map(([k, v]) => [k, String(v)])) }));
    aplicar(cfg ?? r.previa?.config ?? null, r.hojas);
  }

  useEffect(() => {
    if (inicial?.origen === "tabla" && inicial.documento_id) { const id = inicial.documento_id; const t = setTimeout(() => abrir(id, inicial.config.fila_encabezado ?? null, inicial.config), 0); return () => clearTimeout(t); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function entrada(): EntradaRegistros | null {
    if (modo === "lista") return { tipo: "lista", texto };
    if (!docId || !h) return null;
    return { tipo: "tabla", documentoId: docId, cfg: { hoja: h.nombre, fila_encabezado: fila ? Number(fila) : null, rellenar, subtotales: subtot, fijos: Object.fromEntries(Object.entries(fijos).filter(([, v]) => v.trim())), columnas: h.columnas.map((c) => ({ indice: c.indice, encabezado: c.encabezado, campo: mapeo[c.indice] ?? "" })) } };
  }

  async function previa() {
    const e = entrada(); if (!e) return;
    setCargando(true); setError(null);
    const r = await vistaPreviaR(proyectoId, entidad, e);
    setCargando(false);
    if (!r.ok) { setError(r.error); setVista(null); return; }
    setVista(r.vista);
  }

  async function importar() {
    const e = entrada(); if (!e) return;
    setCargando(true); setError(null);
    const r = await importarR(proyectoId, entidad, e, { nombre, documentoId: modo === "lista" ? docLista || null : docId, plantilla: guardarComo, parametros: Object.fromEntries(Object.entries(parametros).map(([k, v]) => [k, Number(v.replace(",", "."))])) });
    if (!r.ok) { setCargando(false); setError(r.error); return; }
    const cuadra = r.vista.control === null ? "" : Math.abs(r.vista.control - r.vista.cantidad) < 1e-6 ? ` Cuadra con el total del archivo (${num(r.vista.control)}).` : ` El archivo declara ${num(r.vista.control)} en total y se leyeron ${num(r.vista.cantidad)}: revisa los subtotales.`;
    setFinal(`Fuente guardada: ${r.registros} fila(s)${r.vista.cantidad !== r.registros ? `, que suman ${num(r.vista.cantidad)}` : ""}.${cuadra} ${r.cruce.conTexto ? ` Cruce de ${def.nombre.toLowerCase()} (todas sus fuentes): ${r.cruce.conUnidad} de ${r.cruce.conTexto} fila(s) con unidad reconocida${r.cruce.conProceso ? `, ${r.cruce.conProceso} con proceso` : ""}.` : ""}${r.cruce.sinReconocer ? ` ${r.cruce.sinReconocer} nombre(s) a la bandeja de Unidades.` : ""} Evaluando las reglas de cruce…`);
    const nuevas = await evaluarTrasR(proyectoId);
    setCargando(false);
    setFinal((f) => `${f?.replace(" Evaluando las reglas de cruce…", "")} ${nuevas ? `${nuevas} alerta(s) nueva(s).` : ""}`);
    router.refresh();
  }

  const opciones = [{ clave: "", nombre: "(no usar)" }, ...def.campos.map((c) => ({ clave: c.clave, nombre: c.nombre }))];
  const ayudaLista = def.lista.map((k) => def.campos.find((c) => c.clave === k)?.nombre ?? k).join(" | ");

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2 text-sm">
        {(["tabla", "lista"] as const).map((m) => (
          <button key={m} type="button" onClick={() => { setModo(m); setVista(null); setError(null); }} className={modo === m ? "btn" : "btn-ghost"}>{m === "tabla" ? "Desde una tabla (Excel o CSV)" : "Pegar una lista (PDF, presentación…)"}</button>
        ))}
      </div>

      {modo === "tabla" ? (
        <div className="card flex flex-col gap-3 p-4">
          <b className="text-sm">1. Archivo</b>
          {tablas.length ? (
            <select className="input max-w-xl" value={docId ?? ""} onChange={(e) => e.target.value && abrir(e.target.value, null, null)} aria-label="Archivo">
              <option value="">Elige el archivo…</option>
              {tablas.map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}
            </select>
          ) : <p className="text-sm text-muted">No hay tablas en Documentos. Sube el archivo en .xlsx o .csv, o pega una lista.</p>}
          {hojas && (
            <>
              <div className="flex flex-wrap items-end gap-3 text-sm">
                <label className="flex flex-col gap-1 text-xs text-muted">Hoja
                  <select className="input" value={hoja} onChange={(e) => aplicar({ hoja: e.target.value }, hojas)} aria-label="Hoja">{hojas.map((x) => <option key={x.nombre} value={x.nombre}>{x.nombre}{x.oculta ? " (oculta)" : ""} · {x.filas} filas</option>)}</select>
                </label>
                <label className="flex flex-col gap-1 text-xs text-muted">Fila de encabezados
                  <span className="flex gap-2"><input className="input w-20" value={fila} placeholder={String(h?.filaEncabezado ?? "")} onChange={(e) => setFila(e.target.value.replace(/\D/g, ""))} /><button type="button" className="btn-ghost py-1 text-xs" onClick={() => docId && abrir(docId, fila ? Number(fila) : null, { hoja, rellenar, subtotales: subtot, fijos, columnas: h?.columnas.map((c) => ({ indice: c.indice, encabezado: c.encabezado, campo: mapeo[c.indice] ?? "" })) })}>Releer encabezados</button></span>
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
                          <select className="input" value={mapeo[c.indice] ?? ""} onChange={(e) => { setMapeo({ ...mapeo, [c.indice]: e.target.value }); setVista(null); }}>
                            {opciones.map((x) => <option key={x.clave} value={x.clave}>{x.nombre}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <details className="text-sm">
                <summary className="cursor-pointer text-muted">Valor fijo para todas las filas (opcional)</summary>
                <div className="mt-2 flex flex-wrap gap-3">
                  {camposFijables.map((c) => (
                    <label key={c.clave} className="flex flex-col gap-1 text-xs text-muted">{c.nombre}
                      <input className="input w-48" value={fijos[c.clave] ?? ""} onChange={(e) => { setFijos({ ...fijos, [c.clave]: e.target.value }); setVista(null); }} placeholder="p. ej. 2027" />
                    </label>
                  ))}
                </div>
              </details>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={rellenar} onChange={(e) => { setRellenar(e.target.checked); setVista(null); }} /> Las celdas vacías (o combinadas) toman el valor de arriba</label>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={subtot} onChange={(e) => { setSubtot(e.target.checked); setVista(null); }} /> Hay filas de subtotal (una fila resume a las de abajo): se guardan como control y cada cosa se cuenta una vez</label>
              <label className="flex flex-col gap-1 text-xs text-muted">Guardar este mapeo como plantilla (opcional)<input className="input max-w-sm" value={guardarComo} onChange={(e) => setGuardarComo(e.target.value)} placeholder={`Por ejemplo: ${def.nombre} (formato del cliente)`} /></label>
            </>
          )}
        </div>
      ) : (
        <div className="card flex flex-col gap-3 p-4">
          <b className="text-sm">1. Lista</b>
          <p className="text-xs text-muted">Una línea por {def.singular}, con los campos separados por «|» en este orden: <code>{ayudaLista}</code>. Los que no tengas déjalos vacíos o con «—». En la unidad puedes poner la ruta con «&gt;» (VP &gt; Gerencia). Las líneas que empiezan con # se ignoran.</p>
          <textarea className="input min-h-64 font-mono text-xs" value={texto} onChange={(e) => { setTexto(e.target.value); setVista(null); }} placeholder={def.ejemplo} aria-label="Lista" />
          <label className="flex flex-col gap-1 text-xs text-muted">Documento del que sale (opcional)
            <select className="input max-w-xl" value={docLista} onChange={(e) => setDocLista(e.target.value)} aria-label="Documento de origen"><option value="">—</option>{documentos.map((d) => <option key={d.id} value={d.id}>{d.titulo}</option>)}</select>
          </label>
        </div>
      )}

      <div className="card flex flex-col gap-3 p-4">
        <b className="text-sm">{modo === "tabla" ? "3" : "2"}. Fuente</b>
        <div className="flex flex-wrap items-end gap-3">
          <label className="flex w-96 max-w-full flex-col gap-1 text-xs text-muted">Nombre de la fuente<input className="input w-full" value={nombre} onChange={(e) => setNombre(e.target.value)} placeholder="El título del documento" aria-label="Nombre de la fuente" /></label>
          {(def.parametros ?? []).map((p) => (
            <label key={p.clave} className="flex flex-col gap-1 text-xs text-muted">{p.nombre}<input className="input w-32" inputMode="decimal" value={parametros[p.clave] ?? ""} onChange={(e) => setParametros({ ...parametros, [p.clave]: e.target.value })} aria-label={p.nombre} /></label>
          ))}
        </div>
        <p className="text-xs text-muted">Si ya hay una fuente con ese nombre, sus filas se reemplazan por las de esta lectura.</p>
        <div className="flex gap-2">
          <button type="button" className="btn-ghost" disabled={cargando || (modo === "tabla" ? !h : !texto.trim())} onClick={previa}>Vista previa</button>
          <button type="button" className="btn" disabled={cargando || !vista || nombre.trim().length < 2} onClick={importar}>Importar</button>
        </div>
        {cargando && <p className="text-sm text-muted">Trabajando…</p>}
        {error && <p className="text-sm text-bad">{error}</p>}
        {final && <p className="text-sm text-ok">{final} <Link className="text-accent" href={`/p/${codigo}/${def.ruta}`}>Ver {def.nombre.toLowerCase()}</Link></p>}
      </div>

      {vista && (
        <div className="card flex flex-col gap-3 p-4 text-sm">
          <b>Vista previa</b>
          <p>
            {vista.registros} fila(s){vista.cantidad !== vista.registros ? `, que suman ${num(vista.cantidad)}` : ""}
            {vista.subtotales ? ` · ${vista.subtotales} fila(s) de subtotal` : ""}{vista.saltadas ? ` · ${vista.saltadas} fila(s) saltada(s) (totales o vacías)` : ""}
          </p>
          {vista.control !== null && (
            <p className={Math.abs(vista.control - vista.cantidad) < 1e-6 ? "text-ok" : "text-warn"}>
              El archivo declara {num(vista.control)} en total: {Math.abs(vista.control - vista.cantidad) < 1e-6 ? "cuadra con lo leído." : `se leyeron ${num(vista.cantidad)}. Revisa el mapeo o marca las filas de subtotal.`}
            </p>
          )}
          <p>Unidades reconocidas: <b>{vista.unidades.reconocidas}</b>{vista.unidades.sinReconocer.length ? <> · sin reconocer (irán a la bandeja): <span className="text-warn">{vista.unidades.sinReconocer.map((x) => `${x.texto} (${x.veces})`).join(", ")}</span></> : ""}</p>
          {vista.procesos.reconocidos + vista.procesos.sinReconocer > 0 && <p>Procesos reconocidos en el mapa que manda: <b>{vista.procesos.reconocidos}</b> de {vista.procesos.reconocidos + vista.procesos.sinReconocer}</p>}
          {vista.errores.length > 0 && <p className="text-warn">Valores que no se pudieron leer: {vista.errores.slice(0, 8).map((e) => `${e.fila ? `fila ${e.fila}, ` : ""}${e.campo}: «${e.valor}»`).join(" · ")}{vista.errores.length > 8 ? "…" : ""}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="text-left text-muted"><tr className="border-b border-line"><th className="px-2 py-1">Fila</th><th className="px-2 py-1">{def.singular[0].toUpperCase() + def.singular.slice(1)}</th><th className="px-2 py-1">Estado</th><th className="px-2 py-1 text-right">Cant.</th><th className="px-2 py-1">Unidad</th><th className="px-2 py-1">Detalle</th></tr></thead>
              <tbody className="divide-y divide-line">{vista.muestra.map((m, i) => <tr key={i}><td className="px-2 py-1 text-muted">{m.fila ?? ""}</td><td className="px-2 py-1">{m.codigo && m.codigo !== m.nombre ? <span className="font-mono text-muted">{m.codigo} </span> : null}{m.nombre}</td><td className="px-2 py-1">{m.estado ?? "—"}</td><td className="px-2 py-1 text-right">{num(m.cantidad)}</td><td className="px-2 py-1">{m.unidad ?? "—"}</td><td className="px-2 py-1 text-muted">{m.detalle}</td></tr>)}</tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
