import type { ReactNode } from "react";
import { svgSeguro, type BloqueR, type EntregableR, type TablaDato } from "@/lib/informe-campos";

/**
 * Texto con formato mínimo, sin HTML: párrafos separados por línea en blanco, listas con «- », **negritas** y *cursivas*.
 * Se arma con elementos de React (nada de innerHTML), así que lo que escriba el equipo no puede inyectar código.
 */
function enLinea(t: string): ReactNode[] {
  const partes: ReactNode[] = [];
  const re = /\*\*([^*]+)\*\*|\*([^*]+)\*/g;
  let i = 0, m: RegExpExecArray | null, k = 0;
  while ((m = re.exec(t))) {
    if (m.index > i) partes.push(t.slice(i, m.index));
    partes.push(m[1] ? <strong key={k++}>{m[1]}</strong> : <em key={k++}>{m[2]}</em>);
    i = m.index + m[0].length;
  }
  if (i < t.length) partes.push(t.slice(i));
  return partes;
}
export function Md({ texto }: { texto: string }) {
  const bloques = texto.replace(/\r/g, "").split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  return (
    <>
      {bloques.map((b, i) => {
        const lineas = b.split("\n");
        if (lineas.every((l) => /^\s*[-•]\s+/.test(l))) return <ul key={i} className="list-disc pl-5">{lineas.map((l, j) => <li key={j}>{enLinea(l.replace(/^\s*[-•]\s+/, ""))}</li>)}</ul>;
        return <p key={i}>{lineas.map((l, j) => <span key={j}>{j > 0 && <br />}{enLinea(l)}</span>)}</p>;
      })}
    </>
  );
}

export function TablaInforme({ t }: { t: TablaDato }) {
  return (
    <figure className="informe-dato flex flex-col gap-1">
      <figcaption className="text-sm font-semibold">{t.titulo}</figcaption>
      {t.dibujo && svgSeguro(t.dibujo.svg) && (
        <div className="informe-organigrama overflow-x-auto rounded-md border border-line bg-white [&>svg]:h-auto [&>svg]:max-w-full" dangerouslySetInnerHTML={{ __html: svgSeguro(t.dibujo.svg)! }} />
      )}
      {t.columnas.length > 0 && (
        <div className="overflow-x-auto">
          <table className={`w-full text-sm ${t.columnas.length > 3 ? "min-w-[34rem]" : ""}`}>
            <thead className="text-left text-xs text-muted"><tr className="border-b border-line">{t.columnas.map((c, i) => <th key={i} className={`px-2 py-1 ${i > 0 ? "text-right" : ""}`}>{c}</th>)}</tr></thead>
            <tbody className="divide-y divide-line">{t.filas.map((f, i) => <tr key={i}>{f.map((v, j) => <td key={j} className={`px-2 py-1 ${j > 0 ? "text-right tabular" : ""}`}>{typeof v === "number" ? v.toLocaleString("es-VE", { maximumFractionDigits: 2 }) : v}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
      {t.nota && <p className="text-xs text-muted">{t.nota}</p>}
    </figure>
  );
}

export function BloqueInforme({ b, marcas = false }: { b: BloqueR; marcas?: boolean }) {
  if (b.tipo === "texto") return (
    <div className="informe-texto flex flex-col gap-2">
      <Md texto={b.md} />
      {b.hallazgos.length > 0 && <p className="text-xs text-muted">Sustento: {b.hallazgos.map((h) => h.codigo).join(", ")}</p>}
      {marcas && !b.hallazgos.length && <p className="no-imprimir text-xs text-warn">Sin hallazgo validado que lo respalde.</p>}
    </div>
  );
  if (b.tipo === "nota_interna") return <div className="no-imprimir rounded-md border border-dashed border-warn p-3 text-sm"><span className="text-xs font-semibold text-warn">Nota interna (no sale al cliente)</span><Md texto={b.md} /></div>;
  if (b.tipo === "hallazgo") return (
    <div className="informe-hallazgo flex flex-col gap-1.5 border-l-2 border-accent pl-3">
      <span className="text-xs text-muted">{b.codigo} · {b.dimension}</span>
      <b>{b.titulo}</b>
      <p>{b.enunciado}</p>
      {b.citas.map((c, i) => <blockquote key={i} className="text-sm italic text-muted">«{c.texto}» <span className="not-italic">({c.fuente})</span></blockquote>)}
      {b.sensible && <p className="text-xs text-muted">Hallazgo sensible: se presenta sin citas textuales.</p>}
    </div>
  );
  return <TablaInforme t={b.tabla} />;
}

export function DocumentoInforme({ e, marcas = false, pie }: { e: EntregableR; marcas?: boolean; pie?: ReactNode }) {
  return (
    <article className="informe flex flex-col gap-8">
      <header className="flex flex-col gap-1 border-b border-line pb-4">
        <span className="font-mono text-xs text-muted">{e.codigo}</span>
        <h1 className="font-display text-2xl font-semibold">{e.titulo}</h1>
        {e.cliente && <p className="text-sm text-muted">{e.cliente}</p>}
      </header>
      <nav className="no-imprimir flex flex-col gap-0.5 text-sm">{e.secciones.map((s) => <a key={s.codigo} href={`#s-${s.codigo}`} className="hover:text-accent">{s.codigo}. {s.titulo}</a>)}</nav>
      {e.secciones.map((s) => (
        <section key={s.codigo} id={`s-${s.codigo}`} className="informe-seccion flex flex-col gap-4">
          <h2 className="font-display text-xl font-semibold">{s.codigo}. {s.titulo}</h2>
          {s.bloques.length ? s.bloques.map((b, i) => <BloqueInforme key={i} b={b} marcas={marcas} />) : <p className="text-sm text-muted">Sección sin contenido todavía.</p>}
        </section>
      ))}
      {pie}
    </article>
  );
}
