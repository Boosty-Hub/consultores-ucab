import Link from "next/link";
import type { ReactNode } from "react";

/** Curva acumulada con área, rejilla tenue y punto final destacado. Escala única de 0 al máximo. */
export function Sparkline({ valores, tono = "accent" }: { valores: number[]; tono?: "accent" | "ok" | "warn" | "bad" }) {
  if (valores.length < 2) return <div className="h-[24px]" />;
  const max = Math.max(...valores, 1);
  const W = 100, H = 24, pad = 2.5;
  const pts = valores.map((v, i) => [(i / (valores.length - 1)) * (W - pad * 2) + pad, H - pad - (v / max) * (H - pad * 2)] as const);
  const linea = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const area = `${linea} L${pts[pts.length - 1][0].toFixed(1)} ${H} L${pts[0][0].toFixed(1)} ${H}Z`;
  const [ux, uy] = pts[pts.length - 1];
  const c = `var(--${tono})`;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="block h-[24px] w-full" aria-hidden="true">
      <line x1="0" x2={W} y1={H - pad} y2={H - pad} stroke="var(--line)" strokeWidth="0.6" />
      <path d={area} fill={`color-mix(in oklab, ${c} 16%, transparent)`} />
      <path d={linea} fill="none" stroke={c} strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      <circle cx={ux} cy={uy} r="2.4" fill={c} />
    </svg>
  );
}

/** Cifra principal con cambio de la semana y curva; si tiene enlace, lleva a la lista que la explica. */
export function Cifra({ valor, etiqueta, cambio, nota, serie, tono, href }: {
  valor: ReactNode; etiqueta: string; cambio?: { texto: string; bueno: boolean } | null; nota?: string; serie?: number[]; tono?: "accent" | "ok" | "warn" | "bad"; href?: string;
}) {
  const cuerpo = (
    <>
      <span className="flex items-baseline gap-2">
        <span className="font-display text-2xl font-semibold tabular">{valor}</span>
        {cambio && <span className={`text-xs font-semibold ${cambio.bueno ? "text-ok" : "text-bad"}`}>{cambio.texto}</span>}
      </span>
      <span className="text-xs text-muted">{etiqueta}</span>
      {serie && <Sparkline valores={serie} tono={tono} />}
      {nota && <span className="text-xs text-muted">{nota}</span>}
    </>
  );
  return href ? <Link href={href} className="kpi-link">{cuerpo}</Link> : <div className="kpi-link">{cuerpo}</div>;
}

/** Cobertura de preguntas: cubiertas (verde), parciales (ámbar) y pendientes, sobre un total. */
export function Medidor({ cubiertas, parciales, total }: { cubiertas: number; parciales: number; total: number }) {
  if (!total) return <span className="text-xs text-muted">—</span>;
  const n = Math.min(total, 8);
  const esc = n / total;
  const c = Math.round(cubiertas * esc), p = Math.round(parciales * esc);
  return (
    <span className="inline-flex items-center gap-1.5" title={`${cubiertas} cubiertas, ${parciales} parciales de ${total}`}>
      <span className="medidor">{Array.from({ length: n }, (_, i) => <i key={i} className={i < c ? "f" : i < c + p ? "p" : ""} />)}</span>
      <span className="font-mono text-xs text-muted tabular">{cubiertas}/{total}</span>
    </span>
  );
}

/** Fuerza de la evidencia de un hallazgo: fuentes independientes (entrevistas distintas + documentos). 4 o más = llena. */
export function Fuerza({ entrevistas, documentos }: { entrevistas: number; documentos: number }) {
  const n = entrevistas + documentos;
  return (
    <span className="inline-flex items-center gap-1.5" title={`${entrevistas} entrevista(s) · ${documentos} documento(s)`}>
      <span className="fuerza"><b style={{ width: `${Math.min(n / 4, 1) * 100}%`, background: n >= 2 ? "var(--accent)" : "var(--warn)" }} /></span>
      <span className="font-mono text-xs text-muted tabular">{n}</span>
    </span>
  );
}

/** Serie acumulada semanal (últimas n semanas) a partir de fechas ISO. */
export function serieSemanal(fechas: (string | null | undefined)[], n = 8) {
  const ahora = Date.now();
  const sem = 7 * 86400000;
  return Array.from({ length: n }, (_, i) => {
    const corte = ahora - (n - 1 - i) * sem;
    return fechas.filter((f) => f && new Date(f).getTime() <= corte).length;
  });
}

export function deEstaSemana(fechas: (string | null | undefined)[]) {
  const corte = Date.now() - 7 * 86400000;
  return fechas.filter((f) => f && new Date(f).getTime() > corte).length;
}
