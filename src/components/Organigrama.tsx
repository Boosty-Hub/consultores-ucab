"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  CAJA, COLORES_CLAROS, COLORES_OSCUROS, armar, colorTipo, dibujar, hijosDe, indicadores, niveles, normalizar, svgCompleto,
  type ConfigEstructura, type MarcaCaja, type NodoOrg,
} from "@/lib/organigrama";

type Props = {
  nodos: NodoOrg[]; tipos: { clave: string; nombre: string }[]; cfg: ConfigEstructura; apilarInicial: number; base: string; titulo: string; pie: string; archivo: string;
  /** Escenarios: marca por caja (nueva, movida…), su leyenda, acciones en la ficha y a dónde lleva «Abrir la unidad» (null = no se muestra). */
  marcas?: Record<string, MarcaCaja>; leyendaMarcas?: MarcaCaja[]; ficha?: (u: NodoOrg) => ReactNode; enlaceUnidad?: (u: NodoOrg) => string | null; seleccionInicial?: string | null;
  /** Texto en diagonal sobre el dibujo (p. ej., «Borrador de sesión»). */
  marcaAgua?: string;
  /** Sin ficha lateral ni indicadores: para poner dos organigramas lado a lado. */
  compacto?: boolean;
  /** Encuadre controlado desde afuera (zoom y desplazamiento sincronizados entre dos organigramas). */
  vistaExterna?: VistaOrg; onVista?: (v: VistaOrg | ((v: VistaOrg) => VistaOrg)) => void;
};
export type VistaOrg = { x: number; y: number; k: number };
type Vista = VistaOrg;

function descargar(nombre: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = nombre;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export function Organigrama({ nodos, tipos, cfg, apilarInicial, base, titulo, pie, archivo, marcas, leyendaMarcas, ficha, enlaceUnidad, seleccionInicial, marcaAgua, compacto, vistaExterna, onVista }: Props) {
  const [inactivas, setInactivas] = useState(false);
  const visibles = useMemo(() => (inactivas ? nodos : nodos.filter((n) => n.activa)), [nodos, inactivas]);
  const hijos = useMemo(() => hijosDe(visibles), [visibles]);
  const nivel = useMemo(() => niveles(hijos), [hijos]);
  const porId = useMemo(() => new Map(nodos.map((n) => [n.id, n])), [nodos]);
  const maxNivel = useMemo(() => Math.max(0, ...nivel.values()), [nivel]);
  const [apilar, setApilar] = useState(apilarInicial);
  const [abiertas, setAbiertas] = useState<Set<string>>(() => {
    const h = hijosDe(nodos.filter((n) => n.activa));
    const nv = niveles(h);
    const s = new Set([...nv].filter(([, d]) => d < Math.min(apilarInicial, 4)).map(([id]) => id));
    // con una unidad elegida al entrar (volviendo de una acción), abrir el camino hasta ella
    const pid = new Map(nodos.map((n) => [n.id, n.padre_id]));
    let cur = seleccionInicial ? pid.get(seleccionInicial) : null;
    for (let i = 0; cur && i < 40; i++) { s.add(cur); cur = pid.get(cur) ?? null; }
    return s;
  });
  const [raiz, setRaiz] = useState<string | null>(null);
  const [sel, setSel] = useState<string | null>(() => (seleccionInicial && nodos.some((n) => n.id === seleccionInicial) ? seleccionInicial : null));
  const [q, setQ] = useState("");
  const [marcarTramo, setMarcarTramo] = useState(true);
  const [oscuro, setOscuro] = useState(false);
  const [vistaLocal, setVistaLocal] = useState<Vista>({ x: 0, y: 20, k: 0.8 });
  const vista = vistaExterna ?? vistaLocal;
  const setVista = useCallback((v: Vista | ((v: Vista) => Vista)) => (onVista ? onVista(v) : setVistaLocal(v)), [onVista]);
  const [centrar, setCentrar] = useState<string | "ajustar" | null>(() => (seleccionInicial && nodos.some((n) => n.id === seleccionInicial) ? seleccionInicial : "inicio"));
  const caja = useRef<HTMLDivElement>(null);
  const arrastre = useRef<{ x: number; y: number; vx: number; vy: number; movio: boolean } | null>(null);

  useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const f = () => setOscuro(m.matches);
    f();
    m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);

  const ind = useMemo(() => indicadores(nodos, cfg), [nodos, cfg]);
  const plano = useMemo(() => armar(visibles, { raiz, abiertas, apilar }), [visibles, raiz, abiertas, apilar]);
  const nombreTipo = useMemo(() => new Map(tipos.map((t) => [t.clave, t.nombre])), [tipos]);
  const claves = useMemo(() => tipos.map((t) => t.clave), [tipos]);
  const colores = oscuro ? COLORES_OSCUROS : COLORES_CLAROS;
  const coincidencias = useMemo(() => {
    const k = normalizar(q);
    if (k.length < 2) return [];
    return visibles.filter((n) => normalizar(`${n.nombre} ${n.codigo ?? ""}`).includes(k));
  }, [q, visibles]);
  const resaltadas = useMemo(() => new Set(coincidencias.map((n) => n.id)), [coincidencias]);
  const opciones = { colores, tipos: claves, nombreTipo, ind, cfg, seleccion: sel, resaltadas, marcarTramo, marcas };
  const markup = dibujar(plano, opciones);

  const ancestros = useCallback((id: string) => {
    const out: string[] = [];
    let cur = porId.get(id);
    for (let i = 0; cur?.padre_id && i < 40; i++) { out.unshift(cur.padre_id); cur = porId.get(cur.padre_id); }
    return out;
  }, [porId]);

  // Centrar o ajustar después de que el plano cambia.
  useEffect(() => {
    if (!centrar || !caja.current) return;
    const cw = caja.current.clientWidth, ch = caja.current.clientHeight;
    if (centrar === "ajustar" || centrar === "inicio") {
      const k = Math.min(cw / (plano.w + 40), ch / (plano.h + 40), 1);
      if (centrar === "ajustar" || k >= 0.5) setVista({ k, x: (cw - plano.w * k) / 2, y: 20 });
      else {
        const top = plano.cajas.find((b) => b.y === 0) ?? plano.cajas[0];
        const kk = 0.85;
        setVista({ k: kk, x: cw / 2 - ((top?.x ?? 0) + CAJA.w / 2) * kk, y: 20 });
      }
    } else {
      const b = plano.cajas.find((x) => x.n.id === centrar);
      if (b) setVista((v) => { const k = Math.max(v.k, 0.7); return { k, x: cw / 2 - (b.x + CAJA.w / 2) * k, y: ch / 3 - (b.y + CAJA.h / 2) * k }; });
    }
    setCentrar(null);
  }, [centrar, plano, setVista]);

  // Rueda = zoom alrededor del cursor (el listener no es pasivo para no desplazar la página).
  useEffect(() => {
    const el = caja.current;
    if (!el) return;
    const f = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const px = e.clientX - r.left, py = e.clientY - r.top;
      setVista((v) => {
        const k = Math.min(2.5, Math.max(0.08, v.k * Math.exp(-e.deltaY * 0.0015)));
        return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k };
      });
    };
    el.addEventListener("wheel", f, { passive: false });
    return () => el.removeEventListener("wheel", f);
  }, [setVista]);

  const zoom = (f: number) => {
    const el = caja.current;
    if (!el) return;
    const px = el.clientWidth / 2, py = el.clientHeight / 2;
    setVista((v) => { const k = Math.min(2.5, Math.max(0.08, v.k * f)); return { k, x: px - ((px - v.x) * k) / v.k, y: py - ((py - v.y) * k) / v.k }; });
  };

  const ir = (id: string) => {
    if (raiz && !ancestros(id).includes(raiz) && id !== raiz) setRaiz(null);
    setAbiertas((a) => new Set([...a, ...ancestros(id)]));
    setSel(id);
    setCentrar(id);
  };
  const plegar = (id: string) => setAbiertas((a) => { const s = new Set(a); if (s.has(id)) s.delete(id); else s.add(id); return s; });
  const desplegarDebajo = (id: string) => {
    const s = new Set(abiertas);
    const rec = (x: string) => { s.add(x); for (const k of hijos.get(x) ?? []) rec(k.id); };
    rec(id);
    setAbiertas(s);
  };

  const onDown = (e: React.PointerEvent) => {
    arrastre.current = { x: e.clientX, y: e.clientY, vx: vista.x, vy: vista.y, movio: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onMove = (e: React.PointerEvent) => {
    const a = arrastre.current;
    if (!a) return;
    const dx = e.clientX - a.x, dy = e.clientY - a.y;
    if (Math.abs(dx) + Math.abs(dy) > 4) a.movio = true;
    if (a.movio) setVista((v) => ({ ...v, x: a.vx + dx, y: a.vy + dy }));
  };
  const onUp = (e: React.PointerEvent) => {
    const a = arrastre.current;
    arrastre.current = null;
    if (!a || a.movio) return;
    const objetivo = document.elementFromPoint(e.clientX, e.clientY) as Element | null;
    const pl = objetivo?.closest("[data-plegar]")?.getAttribute("data-plegar");
    if (pl) { plegar(pl); return; }
    const id = objetivo?.closest("[data-id]")?.getAttribute("data-id");
    setSel(id ?? null);
  };

  const exportar = async (formato: "svg" | "png") => {
    const n = raiz ? porId.get(raiz)?.nombre : null;
    const svg = svgCompleto(plano, { ...opciones, colores: COLORES_CLAROS, seleccion: null, resaltadas: new Set(), titulo: `${marcaAgua ? `${marcaAgua.toUpperCase()} · ` : ""}${n ? `${titulo} · ${n}` : titulo}`, pie });
    if (formato === "svg") return descargar(`${archivo}.svg`, new Blob([svg], { type: "image/svg+xml" }));
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    img.src = url;
    await img.decode();
    const escala = Math.min(2, 16000 / Math.max(img.width, img.height));
    const c = document.createElement("canvas");
    c.width = Math.round(img.width * escala);
    c.height = Math.round(img.height * escala);
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    URL.revokeObjectURL(url);
    c.toBlob((b) => b && descargar(`${archivo}.png`, b), "image/png");
  };

  const u = sel ? porId.get(sel) : null;
  const tu = u ? ind.tramo.get(u.id) : null;
  const dependientes = useMemo(() => {
    if (!sel) return 0;
    let n = 0;
    const rec = (x: string, g = 0) => { if (g > 40) return; for (const k of hijos.get(x) ?? []) { n++; rec(k.id, g + 1); } };
    rec(sel);
    return n;
  }, [sel, hijos]);
  const color = colorTipo(claves, colores);
  const usados = tipos.filter((t) => visibles.some((n) => n.tipo === t.clave));
  const ramasOpc = ind.cumbre ? [porId.get(ind.cumbre)!, ...(hijos.get(ind.cumbre) ?? [])] : hijos.get(null) ?? [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <select className="input w-auto max-w-[16rem]" value={raiz ?? ""} onChange={(e) => { setRaiz(e.target.value || null); setCentrar("inicio"); }} aria-label="Rama">
            <option value="">Toda la organización</option>
            {ramasOpc.filter(Boolean).map((n) => <option key={n.id} value={n.id}>{n.nombre}</option>)}
            {raiz && !ramasOpc.some((n) => n?.id === raiz) && <option value={raiz}>{porId.get(raiz)?.nombre}</option>}
          </select>
          <div className="relative min-w-[12rem] flex-1 sm:max-w-xs">
            <input className="input w-full" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar una unidad…" aria-label="Buscar una unidad"
              onKeyDown={(e) => { if (e.key === "Enter" && coincidencias[0]) { ir(coincidencias[0].id); } }} />
            {coincidencias.length > 0 && (
              <div className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-md border border-line bg-surface shadow-lg">
                {coincidencias.slice(0, 12).map((n) => (
                  <button key={n.id} type="button" className="block w-full px-3 py-1.5 text-left text-sm hover:bg-surface-2" onClick={() => { ir(n.id); setQ(""); }}>
                    {n.nombre}{n.codigo && <span className="ml-1 font-mono text-xs text-accent">{n.codigo}</span>}
                  </button>
                ))}
                {coincidencias.length > 12 && <p className="px-3 py-1 text-xs text-muted">{coincidencias.length - 12} más: afina la búsqueda.</p>}
              </div>
            )}
          </div>
          <button type="button" className="btn-ghost py-1" onClick={() => { setAbiertas(new Set(visibles.map((n) => n.id))); setCentrar("ajustar"); }}>Desplegar todo</button>
          <button type="button" className="btn-ghost py-1" onClick={() => { setAbiertas(new Set([...nivel].filter(([, d]) => d < Math.min(apilar, 4)).map(([id]) => id))); setCentrar("inicio"); }}>Plegar</button>
          <label className="flex items-center gap-1 text-muted">
            Apilar desde
            <select className="input w-auto py-1" value={apilar} onChange={(e) => setApilar(Number(e.target.value))}>
              {Array.from({ length: maxNivel + 1 }, (_, i) => <option key={i} value={i}>el nivel {i + 1}</option>)}
              <option value={99}>nunca</option>
            </select>
          </label>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          {usados.map((t) => (
            <span key={t.clave} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color(t.clave) }} />{t.nombre}</span>
          ))}
          {leyendaMarcas?.map((m) => (
            <span key={m.etiqueta} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-5 rounded-full" style={{ background: m.color }} />{m.etiqueta}</span>
          ))}
          <label className="flex items-center gap-1"><input type="checkbox" checked={marcarTramo} onChange={(e) => setMarcarTramo(e.target.checked)} /> Reportes directos («!» fuera de la banda {cfg.tramo[0]}–{cfg.tramo[1]})</label>
          {nodos.some((n) => !n.activa) && <label className="flex items-center gap-1"><input type="checkbox" checked={inactivas} onChange={(e) => setInactivas(e.target.checked)} /> Incluir inactivas</label>}
        </div>
      </div>

      <div className={compacto ? "grid gap-4" : "grid gap-4 lg:grid-cols-[minmax(0,1fr)_300px]"}>
        <div className="relative">
          <div ref={caja} className="h-[65vh] min-h-[420px] touch-none select-none overflow-hidden rounded-lg border border-line bg-surface" onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
            style={{ cursor: "grab" }}>
            <svg width="100%" height="100%" role="img" aria-label={`Organigrama: ${plano.cajas.length} unidades visibles`} fontFamily="Helvetica, Arial, sans-serif">
              <g transform={`translate(${vista.x} ${vista.y}) scale(${vista.k})`} dangerouslySetInnerHTML={{ __html: markup }} />
            </svg>
            {marcaAgua && (
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden" aria-hidden>
                <span className="-rotate-12 whitespace-nowrap font-display text-[clamp(1.6rem,5vw,4rem)] font-bold uppercase tracking-widest text-warn opacity-20">{marcaAgua}</span>
              </div>
            )}
          </div>
          <div className="absolute right-2 top-2 flex flex-col gap-1">
            <button type="button" className="btn-ghost h-8 w-8 bg-surface p-0" onClick={() => zoom(1.25)} aria-label="Acercar">+</button>
            <button type="button" className="btn-ghost h-8 w-8 bg-surface p-0" onClick={() => zoom(0.8)} aria-label="Alejar">−</button>
            <button type="button" className="btn-ghost h-8 w-8 bg-surface p-0 text-xs" onClick={() => setCentrar("ajustar")} aria-label="Ajustar a la pantalla" title="Ajustar a la pantalla">⤢</button>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
            <span>{plano.cajas.length} de {visibles.length} unidades a la vista · arrastra para moverte</span>
            <span className="flex-1" />
            <button type="button" className="btn-ghost py-1 text-xs" onClick={() => exportar("png")}>Descargar PNG</button>
            <button type="button" className="btn-ghost py-1 text-xs" onClick={() => exportar("svg")}>Descargar SVG</button>
          </div>
        </div>

        {!compacto && <aside className="card flex flex-col gap-3 p-4 text-sm" aria-live="polite">
          {u ? (
            <>
              <div className="flex flex-col gap-1">
                <span className="flex items-center gap-1.5 text-xs text-muted"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: color(u.tipo) }} />{(u.tipo && nombreTipo.get(u.tipo)) || "Sin tipo"}{u.codigo && <span className="font-mono text-accent">{u.codigo}</span>}{!u.activa && " · inactiva"}</span>
                <h3 className="font-display text-base font-semibold">{u.nombre}</h3>
                {ancestros(u.id).length > 0 && <p className="text-xs text-muted">{ancestros(u.id).map((a) => porId.get(a)?.nombre).join(" › ")}</p>}
              </div>
              <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
                <dt className="text-muted">Reportes directos</dt>
                <dd className="tabular font-medium">
                  {tu?.linea ?? 0}
                  {tu && tu.linea > 0 && (tu.linea < cfg.tramo[0] || tu.linea > cfg.tramo[1]) && <span className="ml-1 text-warn">fuera de {cfg.tramo[0]}–{cfg.tramo[1]}</span>}
                </dd>
                {!!tu?.staff && <><dt className="text-muted">Staff (aparte)</dt><dd className="tabular">{tu.staff}</dd></>}
                <dt className="text-muted">Unidades que dependen</dt><dd className="tabular">{dependientes}</dd>
                <dt className="text-muted">Cargos descritos</dt><dd className="tabular">{u.cargos}</dd>
              </dl>
              <div className="flex flex-wrap gap-2">
                {(hijos.get(u.id) ?? []).length > 0 && <button type="button" className="btn-ghost py-1 text-xs" onClick={() => { setRaiz(u.id); desplegarDebajo(u.id); setCentrar("ajustar"); }}>Ver solo esta rama</button>}
                {(hijos.get(u.id) ?? []).length > 0 && <button type="button" className="btn-ghost py-1 text-xs" onClick={() => desplegarDebajo(u.id)}>Desplegar todo lo de abajo</button>}
                {(() => { const h = enlaceUnidad ? enlaceUnidad(u) : `${base}/unidades/${u.id}`; return h ? <Link href={h} className="btn py-1 text-xs">Abrir la unidad</Link> : null; })()}
              </div>
              {marcas?.[u.id] && <p className="text-xs"><span className="rounded-full px-2 py-0.5 font-semibold" style={{ background: marcas[u.id].color, color: marcas[u.id].texto ?? "#fff" }}>{marcas[u.id].etiqueta}</span></p>}
              {ficha?.(u)}
            </>
          ) : (
            <p className="text-muted">Toca una caja para ver su ficha: dónde está, cuántos le reportan, cuánto cuelga de ella y sus cargos descritos. El «+» bajo una caja despliega sus dependientes.</p>
          )}
        </aside>}
      </div>

      {!compacto && <Indicadores ind={ind} cfg={cfg} porId={porId} ir={ir} />}
    </div>
  );
}

function Indicadores({ ind, cfg, porId, ir }: { ind: ReturnType<typeof indicadores>; cfg: ConfigEstructura; porId: Map<string, NodoOrg>; ir: (id: string) => void }) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...ind.histograma.map((h) => h.ids.length));
  const conTramo = ind.histograma.reduce((a, h) => a + h.ids.length, 0);
  const dentro = conTramo - ind.bajo.length - ind.alto.length;
  const maxN = Math.max(ind.maxNiveles, cfg.profundidad_max ?? 0, 1);
  const lista = (ids: string[]) => [...ids].sort((a, b) => (porId.get(a)?.nombre ?? "").localeCompare(porId.get(b)?.nombre ?? ""));
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <section className="card flex flex-col gap-3 p-5">
        <div>
          <h3 className="font-display font-semibold">Tramo de control</h3>
          <p className="text-xs text-muted">
            Unidades según cuántas les reportan en línea directa{cfg.tipos_staff.length ? " (el staff cuenta aparte)" : ""}. Banda objetivo: {cfg.tramo[0]} a {cfg.tramo[1]}.
            {" "}{dentro} de {conTramo} unidades con dependientes están dentro; {ind.bajo.length} por debajo y {ind.alto.length} por encima.
          </p>
        </div>
        <div className="relative">
          <div className="mt-4 flex h-44 items-end gap-[2px] border-b border-line" role="img" aria-label="Histograma de reportes directos por unidad">
            {ind.histograma.map((h) => {
              const enBanda = h.valor >= cfg.tramo[0] && h.valor <= cfg.tramo[1];
              return (
                <div key={h.valor} className={`relative flex h-full flex-1 items-end ${enBanda ? "bg-accent-soft" : ""}`} onPointerEnter={() => setHover(h.valor)} onPointerLeave={() => setHover(null)}>
                  {h.ids.length > 0 && <span className="absolute inset-x-0 text-center text-[10px] tabular text-muted" style={{ bottom: `calc(${(h.ids.length / max) * 100}% + 2px)` }}>{h.ids.length}</span>}
                  {h.ids.length > 0 && <div className={`w-full rounded-t ${enBanda ? "bg-accent" : "bg-warn"} ${hover === h.valor ? "opacity-80" : ""}`} style={{ height: `${(h.ids.length / max) * 100}%`, minHeight: 2 }} />}
                </div>
              );
            })}
          </div>
          <div className="mt-1 flex gap-[2px] text-center text-[10px] text-muted tabular">
            {ind.histograma.map((h) => <span key={h.valor} className="flex-1">{h.valor}</span>)}
          </div>
          <p className="mt-1 text-center text-[11px] text-muted">reportes directos · fondo azul claro: banda objetivo · ámbar: fuera de la banda</p>
          {hover !== null && (() => {
            const h = ind.histograma[hover - 1];
            return (
              <div className="pointer-events-none absolute left-2 top-2 max-w-[80%] rounded-md border border-line bg-surface px-3 py-2 text-xs shadow">
                <p className="font-medium">{h.ids.length} unidad(es) con {h.valor} reporte(s) directo(s)</p>
                {h.ids.slice(0, 5).map((id) => <p key={id} className="truncate text-muted">{porId.get(id)?.nombre}</p>)}
                {h.ids.length > 5 && <p className="text-muted">y {h.ids.length - 5} más</p>}
              </div>
            );
          })()}
        </div>
        {[["Por debajo de la banda", ind.bajo], ["Por encima de la banda", ind.alto]].map(([t, ids]) => (ids as string[]).length > 0 && (
          <details key={t as string} className="text-sm">
            <summary className="cursor-pointer text-muted">{t as string} ({(ids as string[]).length})</summary>
            <ul className="mt-2 flex flex-col gap-1">
              {lista(ids as string[]).map((id) => (
                <li key={id}><button type="button" className="text-left text-accent hover:underline" onClick={() => ir(id)}>{porId.get(id)?.nombre}</button> <span className="tabular text-xs text-muted">{ind.tramo.get(id)?.linea}</span></li>
              ))}
            </ul>
          </details>
        ))}
      </section>

      <section className="card flex flex-col gap-3 p-5">
        <div>
          <h3 className="font-display font-semibold">Profundidad por rama</h3>
          <p className="text-xs text-muted">
            Niveles desde la cabeza de cada rama hasta la unidad más baja{ind.cumbre ? `, bajo ${porId.get(ind.cumbre)?.nombre}` : ""}.
            {cfg.profundidad_max ? ` Máximo configurado: ${cfg.profundidad_max}.` : ""}
          </p>
        </div>
        <ul className="flex flex-col gap-1.5">
          {[...ind.ramas].sort((a, b) => b.niveles - a.niveles || a.nombre.localeCompare(b.nombre)).map((r) => {
            const pasa = cfg.profundidad_max !== null && r.niveles > cfg.profundidad_max;
            return (
              <li key={r.id} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)] items-center gap-2 text-xs sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
                <button type="button" className="truncate text-left hover:text-accent" title={r.nombre} onClick={() => ir(r.id)}>{r.nombre}</button>
                <span className="relative flex items-center gap-1.5">
                  <span className={`h-3 rounded-r ${pasa ? "bg-warn" : "bg-accent"}`} style={{ width: `${(r.niveles / maxN) * 85}%` }} />
                  <span className="tabular text-muted">{r.niveles}</span>
                  {cfg.profundidad_max && <span className="absolute inset-y-[-3px] border-l border-dashed border-fg/50" style={{ left: `${(cfg.profundidad_max / maxN) * 85}%` }} />}
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
