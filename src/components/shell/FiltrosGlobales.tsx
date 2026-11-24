"use client";
import { useRouter } from "next/navigation";
import { useTransition } from "react";

type Opcion = { valor: string; label: string };

/** Área y dimensión globales del proyecto: se guardan en una cookie y todas las vistas las respetan. */
export function FiltrosGlobales({ cookie, area, dim, areas, dims }: { cookie: string; area: string | null; dim: string | null; areas: Opcion[]; dims: Opcion[] }) {
  const router = useRouter();
  const [pendiente, iniciar] = useTransition();
  const guardar = (cambio: { area?: string | null; dim?: string | null }) => {
    const v = { area, dim, ...cambio };
    document.cookie = `${cookie}=${encodeURIComponent(JSON.stringify(v))}; path=/; max-age=${60 * 60 * 24 * 90}; samesite=lax`;
    iniciar(() => router.refresh());
  };
  return (
    <div className={`flex flex-wrap items-center gap-1.5 ${pendiente ? "opacity-60" : ""}`}>
      <label className={`filtro ${area ? "on" : ""}`}>
        <span className="sr-only">Área</span>
        <select value={area ?? ""} onChange={(e) => guardar({ area: e.target.value || null })} aria-label="Filtrar por área">
          <option value="">Área: todas</option>
          {areas.map((a) => <option key={a.valor} value={a.valor}>{a.label}</option>)}
        </select>
      </label>
      <label className={`filtro ${dim ? "on" : ""}`}>
        <span className="sr-only">Dimensión</span>
        <select value={dim ?? ""} onChange={(e) => guardar({ dim: e.target.value || null })} aria-label="Filtrar por dimensión">
          <option value="">Dimensión: todas</option>
          {dims.map((d) => <option key={d.valor} value={d.valor}>{d.label}</option>)}
        </select>
      </label>
      {(area || dim) && <button type="button" className="text-xs text-accent" onClick={() => guardar({ area: null, dim: null })}>Quitar filtros</button>}
    </div>
  );
}
