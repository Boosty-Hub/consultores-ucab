import type { ReactNode } from "react";

const TONOS: Record<string, string> = {
  ok: "bg-ok-soft text-ok",
  warn: "bg-warn-soft text-warn",
  bad: "bg-bad-soft text-bad",
  info: "bg-info-soft text-info",
  acc: "bg-accent-soft text-accent",
  muted: "bg-surface-2 text-muted",
};

export function Chip({ tono = "muted", children }: { tono?: string; children: ReactNode }) {
  return <span className={`chip ${TONOS[tono] ?? TONOS.muted}`}>{children}</span>;
}

export function Kpi({ valor, etiqueta, nota }: { valor: ReactNode; etiqueta: string; nota?: string }) {
  return (
    <div className="card p-4 flex flex-col gap-0.5 min-w-0">
      <span className="font-display text-2xl font-semibold tabular">{valor}</span>
      <span className="text-xs text-muted">{etiqueta}</span>
      {nota && <span className="text-xs text-muted">{nota}</span>}
    </div>
  );
}

export function Seccion({ titulo, accion, children }: { titulo: string; accion?: ReactNode; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">{titulo}</h2>
        {accion}
      </div>
      {children}
    </section>
  );
}

/** Barra apilada horizontal (valores absolutos) con etiqueta y total. */
export function BarraApilada({ etiqueta, partes, total }: { etiqueta: string; partes: { valor: number; color: string; nombre: string }[]; total: number }) {
  const t = Math.max(total, 1);
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,2fr)_3rem] items-center gap-3 text-sm">
      <span className="truncate" title={etiqueta}>{etiqueta}</span>
      <div className="flex h-2.5 overflow-hidden rounded-full bg-surface-2" role="img" aria-label={partes.map((p) => `${p.nombre} ${p.valor}`).join(", ")}>
        {partes.map((p) => (p.valor > 0 ? <span key={p.nombre} style={{ width: `${(p.valor / t) * 100}%`, background: p.color }} title={`${p.nombre}: ${p.valor}`} /> : null))}
      </div>
      <span className="font-mono text-xs text-muted tabular text-right">{partes[0]?.valor ?? 0}/{total}</span>
    </div>
  );
}
