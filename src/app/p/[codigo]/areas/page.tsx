import Link from "next/link";
import { Chip } from "@/components/ui";
import { dimensionesDe, etiquetaDimension, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { NIVEL_EVIDENCIA, resumenAreas } from "@/lib/areas";

export default async function Areas({ params }: PageProps<"/p/[codigo]/areas">) {
  const { codigo } = await params;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const veEvidencia = rol !== "coordinacion";
  const areas = await resumenAreas(p.id, veEvidencia);
  const dims = dimensionesDe(p);
  const base = `/p/${p.codigo}`;

  if (!areas.length) {
    return (
      <div className="card flex flex-col gap-3 p-6">
        <h2 className="font-display text-lg font-semibold">Áreas 360°</h2>
        <p className="text-sm text-muted">Todavía no hay áreas del cliente. Cárgalas en la <Link href={`${base}/ficha`} className="text-accent">ficha del proyecto</Link> (por ejemplo, cada vicepresidencia) y aquí verás todo lo que se sabe de cada una: entrevistas, hallazgos, citas y huecos de evidencia.</p>
      </div>
    );
  }
  const maxDim = Math.max(1, ...areas.flatMap((a) => Object.values(a.hallazgos.porDimension)));
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="font-display text-lg font-semibold">Áreas 360° · ¿qué sabemos de cada área?</h2>
        <div className="flex gap-1.5">
          {(["debil", "media", "solida"] as const).map((n) => <Chip key={n} tono={NIVEL_EVIDENCIA[n].tono}>{NIVEL_EVIDENCIA[n].label} · {areas.filter((a) => a.nivel === n).length}</Chip>)}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {areas.map((a) => (
          <Link key={a.id} href={`${base}/areas/${a.codigo}`} className="card flex flex-col gap-3 p-4 hover:border-accent" style={{ borderTop: `3px solid var(--${NIVEL_EVIDENCIA[a.nivel].tono})` }}>
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0"><span className="font-mono text-xs text-accent">{a.codigo}</span><div className="truncate font-display font-semibold">{a.nombre}</div></div>
              <Chip tono={NIVEL_EVIDENCIA[a.nivel].tono}>{NIVEL_EVIDENCIA[a.nivel].label}</Chip>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg bg-surface-2 py-2"><div className="font-display text-lg font-semibold tabular">{a.entrevistas.realizadas}/{a.entrevistas.plan}</div><div className="text-[11px] text-muted">entrevistas</div></div>
              <div className="rounded-lg bg-surface-2 py-2"><div className="font-display text-lg font-semibold tabular">{veEvidencia ? a.hallazgos.vivos : "—"}</div><div className="text-[11px] text-muted">hallazgos</div></div>
              <div className="rounded-lg bg-surface-2 py-2"><div className="font-display text-lg font-semibold tabular">{veEvidencia ? a.citas : "—"}</div><div className="text-[11px] text-muted">citas verificadas</div></div>
            </div>
            {veEvidencia && (
              <div className="flex flex-col gap-1">
                {dims.map((d) => {
                  const n = a.hallazgos.porDimension[d] ?? 0;
                  return (
                    <div key={d} className="grid grid-cols-[88px_minmax(0,1fr)_20px] items-center gap-2 text-xs">
                      <span className="truncate text-muted">{etiquetaDimension(d, p)}</span>
                      <span className="h-1.5 overflow-hidden rounded-full bg-surface-2"><span className="block h-full bg-accent" style={{ width: `${(n / maxDim) * 100}%` }} /></span>
                      <span className="text-right font-mono tabular">{n || ""}</span>
                    </div>
                  );
                })}
              </div>
            )}
          </Link>
        ))}
      </div>
      <p className="text-xs text-muted">Nivel de evidencia: sólida con 2 o más entrevistas realizadas y 5 o más hallazgos validados; débil sin entrevistas o sin hallazgos; media en lo demás.</p>
    </>
  );
}
