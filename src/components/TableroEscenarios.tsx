import Link from "next/link";
import type { ReactNode } from "react";
import { Chip } from "@/components/ui";
import { ESTADOS_ESCENARIO } from "@/lib/escenarios";
import type { ColumnaTablero, DatosTablero } from "@/lib/escenarios-tablero";

/** Tabla de métricas: una columna por escenario, con semáforo frente al actual (menos es mejor en niveles, tramo fuera de banda y tipos sin catálogo). */
export function TableroEscenarios({ datos, enlace, grande = false }: { datos: DatosTablero; enlace?: (id: string) => string; grande?: boolean }) {
  const { columnas, cfg } = datos;
  const ref = columnas[0].m;
  const semaforo = (v: number, actualV: number, esActual: boolean) => {
    if (esActual || v === actualV) return <span className="tabular">{v}</span>;
    const mejor = v < actualV;
    return (
      <span className={`inline-flex items-center gap-1 tabular font-semibold ${mejor ? "text-ok" : "text-bad"}`} title={mejor ? "Mejora frente al actual" : "Empeora frente al actual"}>
        {v} <span className="text-[11px] font-normal">{mejor ? "▼" : "▲"} {Math.abs(v - actualV)} {mejor ? "mejor" : "peor"}</span>
      </span>
    );
  };
  const filas: { etiqueta: string; nota?: string; celda: (c: ColumnaTablero, esActual: boolean) => ReactNode }[] = [
    { etiqueta: "Unidades", celda: (c) => <span className="tabular">{c.m.unidades}</span> },
    { etiqueta: "Niveles", nota: cfg.profundidad_max ? `máximo configurado ${cfg.profundidad_max}` : "de la cima a la unidad más baja", celda: (c, a) => semaforo(c.m.niveles, ref.niveles, a) },
    { etiqueta: `Tramo dentro de la banda ${cfg.tramo[0]}–${cfg.tramo[1]}`, nota: "unidades con dependientes", celda: (c) => <span className="tabular">{c.m.dentro} de {c.m.conTramo}</span> },
    { etiqueta: "Tramo fuera de la banda", nota: "por debajo + por encima", celda: (c, a) => <span className="flex flex-col">{semaforo(c.m.bajo + c.m.alto, ref.bajo + ref.alto, a)}<span className="text-[11px] text-muted">{c.m.bajo} debajo · {c.m.alto} encima</span></span> },
    { etiqueta: "Tramo más amplio", celda: (c) => c.m.tramoMax ? <span className="text-xs"><b className="tabular">{c.m.tramoMax.n}</b> · {c.m.tramoMax.nombre}</span> : "—" },
    { etiqueta: "Sin tipo o fuera del catálogo", nota: "denominaciones por revisar", celda: (c, a) => semaforo(c.m.sinTipo + c.m.fueraCatalogo, ref.sinTipo + ref.fueraCatalogo, a) },
    { etiqueta: "Cambios frente al actual", nota: "nuevas · fusionadas · eliminadas · movidas · renombradas", celda: (c) => c.cambios ? <span className="text-xs tabular">{c.cambios.nueva} · {c.cambios.fusionada} · {c.cambios.eliminada} · {c.cambios.movida} · {c.cambios.renombrada}</span> : <span className="text-muted">—</span> },
    { etiqueta: "Cambios registrados", celda: (c) => c.cambios ? <span className="tabular">{c.registro}</span> : <span className="text-muted">—</span> },
  ];
  return (
    <div className="card overflow-x-auto">
      <table className={`w-full min-w-[560px] ${grande ? "text-base" : "text-sm"}`}>
        <thead>
          <tr className="border-b border-line align-bottom">
            <th className="w-64 px-4 py-3 text-left text-xs font-medium text-muted">Métrica</th>
            {columnas.map((c) => (
              <th key={c.id} className="px-3 py-3 text-left font-normal">
                {c.id === "actual" ? <span className="font-semibold">Actual</span> : (() => {
                  const cuerpo = (
                    <>
                      <span className="font-mono text-xs text-accent">{c.codigo}</span>
                      <span className="font-semibold">{c.nombre}</span>
                      {c.estado && <span className="self-start"><Chip tono={ESTADOS_ESCENARIO[c.estado].tono}>{ESTADOS_ESCENARIO[c.estado].label}</Chip></span>}
                    </>
                  );
                  return enlace ? <Link href={enlace(c.id)} className="flex flex-col gap-1 hover:text-accent">{cuerpo}</Link> : <span className="flex flex-col gap-1">{cuerpo}</span>;
                })()}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {filas.map((f) => (
            <tr key={f.etiqueta}>
              <td className="px-4 py-2"><span className="block">{f.etiqueta}</span>{f.nota && <span className="text-[11px] text-muted">{f.nota}</span>}</td>
              {columnas.map((c, i) => <td key={c.id} className="px-3 py-2">{f.celda(c, i === 0)}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
