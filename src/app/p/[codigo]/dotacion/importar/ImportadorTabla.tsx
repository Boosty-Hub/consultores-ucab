"use client";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CAMPOS_TABLA, IGNORAR_BASE, MEDIDA, formatoValor, type ConfigTabla, type HojaVista } from "@/lib/dotacion-medidas";
import type { Vista } from "@/lib/importar-tablas";
import { abrirTabla, evaluarTrasTabla, importarTabla, vistaPrevia } from "../actions";

type Doc = { id: string; titulo: string; nombre_archivo: string; lecturas: number };
type Plantilla = { id: string; nombre: string; config: ConfigTabla };
type Previa = { id: string; hojas: string[]; config: ConfigTabla; plantilla_id: string | null; actualizado_en: string };
const norm = (t: string) => t.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function ImportadorTabla({ proyectoId, codigo, documentos, inicial }: { proyectoId: string; codigo: string; documentos: Doc[]; inicial: string | null }) {
  const router = useRouter();
  const [docId, setDocId] = useState<string | null>(inicial);
  const [hojas, setHojas] = useState<HojaVista[] | null>(null);
  const [plantillas, setPlantillas] = useState<Plantilla[]>([]);
  const [previas, setPrevias] = useState<Previa[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [cargando, setCargando] = useState(false);
  const [sel, setSel] = useState<string[]>([]);
  const [mapeo, setMapeo] = useState<Record<number, string>>({});
  const [base, setBase] = useState<HojaVista | null>(null); // la hoja cuyas columnas describe el mapeo
  const [fila, setFila] = useState<string>("");
  const [periodo, setPeriodo] = useState<ConfigTabla["periodo"]>({ origen: "ninguno" });
  const [ignorar, setIgnorar] = useState(IGNORAR_BASE.join(", "));
  const [rellenar, setRellenar] = useState(true);
  const [plantillaId, setPlantillaId] = useState<string>("");
  const [guardarComo, setGuardarComo] = useState("");
  const [vista, setVista] = useState<Vista | null>(null);
  const [final, setFinal] = useState<string | null>(null);

  const ref = useMemo(() => hojas?.find((h) => sel.includes(h.nombre)) ?? null, [hojas, sel]);
  const doc = documentos.find((d) => d.id === docId);

  function aplicar(cfg: Partial<ConfigTabla>, hs: HojaVista[]) {
    const nombres = new Set(hs.map((h) => h.nombre));
    const hojasCfg = (cfg.hojas ?? []).filter((n) => nombres.has(n));
    const r = hs.find((h) => hojasCfg.includes(h.nombre)) ?? hs.find((h) => !h.oculta && h.columnas.length) ?? hs[0];
    setSel(hojasCfg.length ? hojasCfg : r ? [r.nombre] : []);
    const m: Record<number, string> = {};
    for (const c of r?.columnas ?? []) {
      const igual = cfg.columnas?.find((x) => x.encabezado && norm(x.encabezado) === norm(c.encabezado)) ?? cfg.columnas?.find((x) => x.indice === c.indice);
      m[c.indice] = cfg.columnas ? igual?.campo ?? "" : c.sugerido;
    }
    setMapeo(m);
    setBase(r ?? null);
    if (cfg.periodo) setPeriodo(cfg.periodo);
    else setPeriodo(Object.values(m).includes("periodo") ? { origen: "columna" } : { origen: "ninguno" });
    if (cfg.ignorar) setIgnorar(cfg.ignorar.join(", "));
    if (cfg.rellenar !== undefined) setRellenar(cfg.rellenar);
    setVista(null);
  }

  /**
   * Cambia las hojas elegidas. Si la hoja de referencia (la primera elegida) pasa a ser otra con columnas distintas,
   * el mapeo se rehace: se conserva lo que el consultor ya marcó para columnas con el mismo encabezado y el resto se sugiere.
   */
  function cambiarHojas(nuevas: string[]) {
    setVista(null);
    const antes = base;
    const despues = hojas?.find((h) => nuevas.includes(h.nombre));
    setSel(nuevas);
    if (!despues || (antes && despues.firma === antes.firma)) return;
    setBase(despues);
    const previo = new Map((antes?.columnas ?? []).filter((c) => c.encabezado).map((c) => [norm(c.encabezado), mapeo[c.indice] ?? ""]));
    const m: Record<number, string> = {};
    for (const c of despues.columnas) m[c.indice] = previo.get(norm(c.encabezado)) ?? c.sugerido;
    setMapeo(m);
    const tienePeriodo = Object.values(m).includes("periodo");
    if (periodo.origen === "columna" && !tienePeriodo) setPeriodo({ origen: "ninguno" });
    if (periodo.origen === "ninguno" && tienePeriodo) setPeriodo({ origen: "columna" });
  }

  async function abrir(id: string, filaFija: number | null, conservar = false) {
    setCargando(true); setError(null); setVista(null); setFinal(null);
    const r = await abrirTabla(proyectoId, id, filaFija);
    setCargando(false);
    if (!r.ok) { setError(r.error); setHojas(null); return; }
    setHojas(r.hojas); setPlantillas(r.plantillas); setPrevias(r.previas);
    if (conservar) { aplicar({ hojas: sel }, r.hojas); return; }
    const ultima = r.previas[0];
    if (ultima) { aplicar(ultima.config, r.hojas); setPlantillaId(ultima.plantilla_id ?? ""); setFila(ultima.config.fila_encabezado ? String(ultima.config.fila_encabezado) : ""); }
    else { aplicar({}, r.hojas); setPlantillaId(""); setFila(""); }
  }

  // «Volver a leer» llega con el documento elegido: se abre solo (en un callback, no dentro del efecto).
  useEffect(() => {
    if (!inicial) return;
    const t = setTimeout(() => { void abrir(inicial, null); }, 0);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const config = (): ConfigTabla => ({
    hojas: sel,
    fila_encabezado: Number(fila) > 0 ? Number(fila) : null,
    columnas: (ref?.columnas ?? []).map((c) => ({ indice: c.indice, encabezado: c.encabezado, campo: mapeo[c.indice] ?? "" })),
    periodo: periodo.origen === "fijo" ? { origen: "fijo", valor: periodo.valor ?? "" } : { origen: periodo.origen },
    ignorar: ignorar.split(/[,;\n]/).map((x) => x.trim()).filter(Boolean),
    rellenar,
  });

  async function previa() {
    if (!docId) return;
    setCargando(true); setError(null);
    const r = await vistaPrevia(proyectoId, docId, config());
    setCargando(false);
    if (!r.ok) { setError(r.error); return; }
    setVista(r.vista);
  }

  async function importar() {
    if (!docId) return;
    setCargando(true); setError(null);
    const r = await importarTabla(proyectoId, docId, config(), { id: plantillaId || null, nombre: guardarComo });
    if (!r.ok) { setCargando(false); setError(r.error); return; }
    const nuevas = await evaluarTrasTabla(proyectoId).catch(() => 0);
    setCargando(false);
    setFinal(`${r.vista.filas} fila(s) y ${r.vista.datos} dato(s) guardados. ${r.cruce.conUnidad} de ${r.cruce.datos} datos del proyecto quedaron en su unidad y ${r.cruce.conCargo} con su descripción de cargo.${r.cruce.sinReconocer ? ` ${r.cruce.sinReconocer} nombre(s) de unidad en la bandeja.` : ""}${nuevas ? ` ${nuevas} alerta(s) de cruce nuevas.` : ""}`);
    router.refresh();
  }

  if (final) {
    return (
      <div className="card flex flex-col gap-3 p-5" aria-live="polite">
        <h3 className="font-display font-semibold">Listo</h3>
        <p className="text-sm">{final}</p>
        <div className="flex flex-wrap gap-2">
          <Link href={`/p/${codigo}/dotacion`} className="btn">Ver la dotación</Link>
          <Link href={`/p/${codigo}/unidades#pendientes`} className="btn-ghost">Bandeja de nombres de unidad</Link>
          <button type="button" className="btn-ghost" onClick={() => { setFinal(null); setDocId(null); setHojas(null); }}>Importar otra tabla</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="card flex flex-col gap-3 p-5">
        <h3 className="font-display font-semibold">1. Elige la tabla</h3>
        <p className="text-xs text-muted">Sirven Excel (.xlsx) y CSV subidos en Documentos. Un .xls antiguo hay que guardarlo antes como .xlsx.</p>
        {documentos.length ? (
          <div className="max-h-72 divide-y divide-line overflow-auto rounded-lg border border-line">
            {documentos.map((d) => (
              <label key={d.id} className="flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-surface-2">
                <input type="radio" name="doc" checked={docId === d.id} onChange={() => { setDocId(d.id); void abrir(d.id, null); }} />
                <span className="min-w-0 flex-1 truncate text-sm">{d.titulo}</span>
                {d.lecturas > 0 && <span className="text-xs text-ok">leída</span>}
                <span className="hidden font-mono text-xs text-muted sm:inline">{d.nombre_archivo.split(".").pop()}</span>
              </label>
            ))}
          </div>
        ) : <p className="text-sm text-muted">No hay tablas en el proyecto. <Link className="text-accent" href={`/p/${codigo}/documentos`}>Súbelas en Documentos</Link>.</p>}
        {cargando && !hojas && <p className="text-sm text-muted">Abriendo el archivo…</p>}
        {error && <p className="text-sm text-bad">{error}</p>}
      </div>

      {hojas && doc && (
        <div className="card flex flex-col gap-4 p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display font-semibold">2. Dile qué es cada columna</h3>
            {plantillas.length > 0 && (
              <label className="flex items-center gap-2 text-sm">
                <span className="text-muted">Plantilla</span>
                <select className="input py-1" value={plantillaId} onChange={(e) => { setPlantillaId(e.target.value); const p = plantillas.find((x) => x.id === e.target.value); if (p) { aplicar({ ...p.config, hojas: p.config.hojas?.some((n) => hojas.some((h) => h.nombre === n)) ? p.config.hojas : sel }, hojas); setFila(p.config.fila_encabezado ? String(p.config.fila_encabezado) : ""); } }}>
                  <option value="">Ninguna</option>
                  {plantillas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                </select>
              </label>
            )}
          </div>
          {previas.length > 0 && <p className="text-xs text-muted">Este documento ya se leyó {previas.length === 1 ? "una vez" : `${previas.length} veces (con hojas distintas)`}: se cargó el último mapeo. Volver a importar las mismas hojas reemplaza sus datos.</p>}

          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-medium">Hojas ({sel.length} de {hojas.length})</span>
              {ref && hojas.filter((h) => h.firma === ref.firma).length > 1 && (
                <button type="button" className="btn-ghost py-1 text-xs" onClick={() => setSel(hojas.filter((h) => h.firma === ref.firma).map((h) => h.nombre))}>
                  Elegir las {hojas.filter((h) => h.firma === ref.firma).length} hojas con la misma forma que «{ref.nombre}»
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-1">
              {hojas.map((h) => (
                <label key={h.nombre} className={`flex cursor-pointer items-center gap-1 rounded-full border px-3 py-1 text-xs ${sel.includes(h.nombre) ? "border-accent bg-accent-soft text-accent" : "border-line text-muted"}`}>
                  <input type="checkbox" className="sr-only" checked={sel.includes(h.nombre)} onChange={() => cambiarHojas(sel.includes(h.nombre) ? sel.filter((x) => x !== h.nombre) : hojas.filter((x) => sel.includes(x.nombre) || x.nombre === h.nombre).map((x) => x.nombre))} />
                  {h.nombre}{h.oculta ? " (oculta)" : ""} · {h.filas}
                </label>
              ))}
            </div>
          </div>

          {ref ? (
            <>
              <div className="flex flex-wrap items-end gap-3 text-sm">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-muted">Fila de encabezado (vacío = la detecta)</span>
                  <input className="input w-28" inputMode="numeric" value={fila} placeholder={String(ref.encabezado)} onChange={(e) => setFila(e.target.value.replace(/\D/g, ""))} />
                </label>
                <button type="button" className="btn-ghost" disabled={cargando} onClick={() => docId && abrir(docId, Number(fila) > 0 ? Number(fila) : null, true)}>Releer encabezados</button>
                <span className="text-xs text-muted">Columnas de «{ref.nombre}», encabezado en la fila {ref.encabezado}{ref.titulo.includes("·") ? ` · ${ref.titulo.split(" · ").slice(1).join(" · ").slice(0, 120)}` : ""}</span>
              </div>
              <div className="overflow-x-auto rounded-lg border border-line">
                <table className="w-full text-sm">
                  <thead className="bg-surface-2 text-left text-xs text-muted"><tr><th className="px-3 py-2">Columna</th><th className="px-3 py-2">Ejemplos</th><th className="px-3 py-2">Es</th></tr></thead>
                  <tbody className="divide-y divide-line">
                    {ref.columnas.map((c) => (
                      <tr key={c.indice}>
                        <td className="px-3 py-2"><span className="font-medium">{c.encabezado || `(sin título, columna ${c.indice + 1})`}</span><span className="block text-xs text-muted">{c.tipo === "numero" ? "cifras" : c.tipo === "texto" ? "texto" : "vacía"}</span></td>
                        <td className="max-w-[18rem] truncate px-3 py-2 text-xs text-muted">{c.ejemplos.join(" · ")}</td>
                        <td className="px-3 py-2">
                          <select className="input py-1" aria-label={`Campo de ${c.encabezado || `columna ${c.indice + 1}`}`} value={mapeo[c.indice] ?? ""} onChange={(e) => { setVista(null); setMapeo((m) => ({ ...m, [c.indice]: e.target.value })); }}>
                            {CAMPOS_TABLA.map((f) => <option key={f.clave} value={f.clave}>{f.nombre}</option>)}
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-muted">Período de cada fila</span>
                  <select className="input" value={periodo.origen} onChange={(e) => { setVista(null); setPeriodo({ origen: e.target.value as ConfigTabla["periodo"]["origen"], valor: periodo.valor }); }}>
                    <option value="ninguno">Sin período</option>
                    <option value="columna">La columna marcada como período</option>
                    <option value="hoja">El nombre de la hoja (una hoja por mes, por ejemplo)</option>
                    <option value="fijo">Un texto fijo</option>
                  </select>
                  {periodo.origen === "fijo" && <input className="input" placeholder="Ej.: 2026" value={periodo.valor ?? ""} onChange={(e) => setPeriodo({ origen: "fijo", valor: e.target.value })} />}
                </label>
                <label className="flex flex-col gap-1">
                  <span className="text-xs text-muted">Saltar filas que empiezan con (las de «total» se guardan como total de control)</span>
                  <input className="input" value={ignorar} onChange={(e) => { setVista(null); setIgnorar(e.target.value); }} />
                </label>
              </div>
              <label className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={rellenar} onChange={(e) => { setVista(null); setRellenar(e.target.checked); }} />
                Las celdas vacías de unidad y cargo repiten el valor de arriba (celdas combinadas)
              </label>
              <button type="button" className="btn self-start" disabled={cargando || !sel.length} onClick={previa}>{cargando ? "Leyendo…" : "Ver la vista previa"}</button>
            </>
          ) : <p className="text-sm text-muted">Elige al menos una hoja.</p>}
        </div>
      )}

      {vista && (
        <div className="card flex flex-col gap-4 p-5">
          <h3 className="font-display font-semibold">3. Revisa y confirma</h3>
          <p className="text-sm">
            <b>{vista.filas}</b> fila(s) con cifras → <b>{vista.datos}</b> dato(s).
            {vista.ignoradas.length ? ` ${vista.ignoradas.length} saltada(s) (${[...new Set(vista.ignoradas.map((i) => i.texto))].slice(0, 4).join(", ")}).` : ""}
            {vista.sinValores ? ` ${vista.sinValores} sin cifras.` : ""}
            {vista.periodos.length ? ` Períodos: ${vista.periodos.slice(0, 12).join(", ")}${vista.periodos.length > 12 ? "…" : ""}.` : ""}
          </p>
          {!!vista.hojasSinColumnas.length && <p className="text-sm text-warn">Sin columnas mapeadas en: {vista.hojasSinColumnas.join(", ")}.</p>}
          <div className="flex flex-wrap gap-2">
            {Object.entries(vista.agregados).map(([m, a]) => {
              const total = vista.totales[m];
              const cuadra = total === undefined || Math.abs(total - a.valor) < 1e-6;
              return (
                <div key={m} className="rounded-lg border border-line px-3 py-2 text-sm">
                  <span className="block text-xs text-muted">{MEDIDA.get(m)?.nombre}{a.periodos > 1 ? ` (promedio de ${a.periodos} períodos)` : ""}</span>
                  <b>{formatoValor(m, a.valor)}</b>
                  {total !== undefined && <span className={`block text-xs ${cuadra ? "text-ok" : "text-bad"}`}>{cuadra ? "cuadra con el total del archivo" : `el total del archivo dice ${formatoValor(m, total)}`}</span>}
                </div>
              );
            })}
          </div>
          <p className="text-sm">
            Unidades: {vista.unidades.reconocidas} fila(s) reconocidas
            {vista.unidades.aproximadas ? `, ${vista.unidades.aproximadas} ubicadas en una unidad superior (su nombre específico no está en el catálogo)` : ""}
            {vista.unidades.sinUnidad ? `, ${vista.unidades.sinUnidad} sin unidad` : ""}.
          </p>
          {!!vista.unidades.sinReconocer.length && (
            <details className="text-xs">
              <summary className="cursor-pointer text-warn">{vista.unidades.sinReconocer.length} nombre(s) que irán a la bandeja de Unidades</summary>
              <ul className="mt-2 columns-1 sm:columns-2">{vista.unidades.sinReconocer.map((x) => <li key={x.texto}>{x.texto}{x.veces > 1 ? ` (${x.veces})` : ""}</li>)}</ul>
            </details>
          )}
          {!!vista.errores.length && (
            <details open className="text-xs">
              <summary className="cursor-pointer text-bad">{vista.errores.length} celda(s) que no son número (se omiten)</summary>
              <ul className="mt-2">{vista.errores.map((e, i) => <li key={i}>{e.hoja}, fila {e.fila}, {e.columna}: «{e.valor}»</li>)}</ul>
            </details>
          )}
          <div className="overflow-x-auto rounded-lg border border-line">
            <table className="w-full text-xs">
              <thead className="bg-surface-2 text-left text-muted"><tr><th className="px-2 py-1">Hoja · fila</th><th className="px-2 py-1">Período</th><th className="px-2 py-1">Unidad en la tabla → catálogo</th><th className="px-2 py-1">Cargo</th><th className="px-2 py-1">Medida</th><th className="px-2 py-1 text-right">Valor</th></tr></thead>
              <tbody className="divide-y divide-line">
                {vista.muestra.map((d, i) => (
                  <tr key={i}>
                    <td className="whitespace-nowrap px-2 py-1 text-muted">{d.hoja} · {d.fila}</td>
                    <td className="px-2 py-1">{d.periodo ?? "—"}</td>
                    <td className="px-2 py-1">{d.ruta || "—"}{d.ruta && <span className={d.unidad ? "text-ok" : "text-warn"}> → {d.unidad ?? "sin reconocer"}</span>}</td>
                    <td className="px-2 py-1">{d.cargo ?? "—"}</td>
                    <td className="px-2 py-1">{MEDIDA.get(d.medida)?.nombre}</td>
                    <td className="px-2 py-1 text-right font-mono">{formatoValor(d.medida, d.valor)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-sm">
              <span className="text-xs text-muted">Guardar este mapeo como plantilla (opcional)</span>
              <input className="input w-72" placeholder="Ej.: Rotación mensual" value={guardarComo} onChange={(e) => setGuardarComo(e.target.value)} />
            </label>
            <button type="button" className="btn" disabled={cargando || !vista.datos} onClick={importar}>{cargando ? "Importando…" : `Importar ${vista.datos} dato(s)`}</button>
          </div>
          {error && <p className="text-sm text-bad">{error}</p>}
        </div>
      )}
    </div>
  );
}
