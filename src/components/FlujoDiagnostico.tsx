"use client";
import { useEffect, useMemo, useState } from "react";
import { planoFlujo, type Flujo } from "@/lib/diagnostico";

const ANCHO = 900;

/** Sankey fuente → dimensión → tipo. Las bandas llevan el color de su dimensión; al pasar el cursor se aísla el recorrido. */
export function FlujoDiagnostico({ flujo, coloresOscuros }: { flujo: Flujo; coloresOscuros: Record<string, string> }) {
  const [oscuro, setOscuro] = useState(false);
  const [foco, setFoco] = useState<{ nodo?: string; banda?: number } | null>(null);
  const [tip, setTip] = useState<{ x: number; y: number; texto: string } | null>(null);
  useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const f = () => setOscuro(m.matches);
    f(); m.addEventListener("change", f);
    return () => m.removeEventListener("change", f);
  }, []);
  const plano = useMemo(() => planoFlujo(flujo, { ancho: ANCHO }), [flujo]);
  const color = (c: string | null, dim?: string) => (oscuro && dim && coloresOscuros[dim]) || c || "var(--muted)";
  const colorDim = new Map(flujo.nodos.filter((n) => n.columna === 1).map((n) => [n.id.slice(2), n.color]));
  const nombre = new Map(flujo.nodos.map((n) => [n.id, n.etiqueta]));
  const activa = (i: number) => {
    if (!foco) return true;
    if (foco.banda !== undefined) return foco.banda === i;
    // Las bandas están sumadas por tramo: se resaltan las que tocan el nodo (no se puede seguir una cita a través de la dimensión).
    const b = plano.bandas[i];
    return b.de === foco.nodo || b.a === foco.nodo;
  };
  const mover = (e: React.PointerEvent, texto: string) => {
    const r = (e.currentTarget.closest("[data-flujo]") as HTMLElement).getBoundingClientRect();
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, texto });
  };
  if (!flujo.citas) return <div className="card p-6 text-sm text-muted">No hay citas en los hallazgos de esta vista.</div>;
  return (
    <div className="card flex flex-col gap-3 p-4">
      <div data-flujo className="relative overflow-x-auto" onPointerLeave={() => { setFoco(null); setTip(null); }}>
        <svg viewBox={`0 0 ${ANCHO} ${plano.alto + 24}`} className="min-w-[640px]" style={{ width: "100%", height: "auto" }} role="img"
          aria-label={`Flujo de ${flujo.citas} citas: fuente, dimensión y tipo de hallazgo`}>
          {["Fuente", "Dimensión", "Tipo de hallazgo"].map((t, i) => (
            <text key={t} x={[150, ANCHO / 2, ANCHO - 150][i]} y={12} textAnchor={["end", "middle", "start"][i] as "end"} className="fill-[var(--muted)]" style={{ fontSize: 11, letterSpacing: ".04em" }}>{t.toUpperCase()}</text>
          ))}
          <g transform="translate(0,22)">
            {plano.bandas.map((b, i) => (
              <path key={i} d={b.d} fill="none" stroke={color(colorDim.get(b.dimension) ?? null, b.dimension)} strokeWidth={b.ancho}
                strokeOpacity={activa(i) ? (foco ? 0.75 : 0.42) : 0.08} style={{ transition: "stroke-opacity .12s" }}
                onPointerEnter={() => setFoco({ banda: i })}
                onPointerMove={(e) => mover(e, `${nombre.get(b.de)} → ${nombre.get(b.a)}: ${b.valor} cita${b.valor === 1 ? "" : "s"}`)} />
            ))}
            {plano.nodos.map((n) => (
              <g key={n.id} onPointerEnter={() => setFoco({ nodo: n.id })}
                onPointerMove={(e) => mover(e, `${n.etiqueta}: ${n.valor} cita${n.valor === 1 ? "" : "s"} (${Math.round((n.valor / flujo.citas) * 100)} %)`)}>
                <rect x={n.x - 4} y={n.y - 2} width={20} height={n.h + 4} fill="transparent" />
                <rect x={n.x} y={n.y} width={12} height={n.h} rx={3} fill={n.columna === 1 ? color(n.color, n.id.slice(2)) : "var(--muted)"} />
                <text x={n.columna === 0 ? n.x - 8 : n.x + 20} y={n.y + n.h / 2} dy="0.35em" textAnchor={n.columna === 0 ? "end" : "start"}
                  className="fill-[var(--fg)]" style={{ fontSize: 12.5, paintOrder: "stroke", stroke: "var(--surface)", strokeWidth: 4, strokeLinejoin: "round" }}>
                  {n.etiqueta} <tspan className="fill-[var(--muted)]">{n.valor}</tspan>
                </text>
              </g>
            ))}
          </g>
        </svg>
        {tip && (
          <div className="pointer-events-none absolute z-10 rounded-md border border-line bg-surface px-2.5 py-1.5 text-xs shadow-md"
            style={{ left: Math.min(tip.x + 12, ANCHO - 220), top: tip.y + 12 }}>{tip.texto}</div>
        )}
      </div>
      <p className="text-xs text-muted">Cada banda es una cita: sale de su fuente, pasa por la dimensión del hallazgo y llega a su tipo. El ancho es el número de citas. {flujo.citas} cita(s).</p>
      <details className="text-sm">
        <summary className="cursor-pointer text-xs font-medium text-muted">Ver como tabla</summary>
        <table className="mt-2 w-full text-xs">
          <thead><tr className="text-left text-muted"><th className="py-1 font-medium">De</th><th className="font-medium">A</th><th className="text-right font-medium">Citas</th></tr></thead>
          <tbody className="divide-y divide-line">
            {plano.bandas.map((b, i) => <tr key={i}><td className="py-1">{nombre.get(b.de)}</td><td>{nombre.get(b.a)}</td><td className="text-right tabular">{b.valor}</td></tr>)}
          </tbody>
        </table>
      </details>
    </div>
  );
}
