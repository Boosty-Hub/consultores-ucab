"use client";
import { useState } from "react";
import { Organigrama, type VistaOrg } from "@/components/Organigrama";
import type { ConfigEstructura, MarcaCaja, NodoOrg } from "@/lib/organigrama";

type Lado = { nodos: NodoOrg[]; titulo: string; marcas: Record<string, MarcaCaja>; leyenda: MarcaCaja[]; apilar: number; archivo: string; marcaAgua?: string };

/** Dos organigramas, uno junto al otro, con el mismo encuadre: mover o acercar uno mueve el otro. */
export function LadoALado({ antes, despues, tipos, cfg, base, pie }: { antes: Lado; despues: Lado; tipos: { clave: string; nombre: string }[]; cfg: ConfigEstructura; base: string; pie: string }) {
  const [vista, setVista] = useState<VistaOrg>({ x: 0, y: 20, k: 0.8 });
  const [sincronizar, setSincronizar] = useState(true);
  const lado = (l: Lado) => (
    <div className="flex min-w-0 flex-col gap-2">
      <h3 className="font-display font-semibold">{l.titulo}</h3>
      <Organigrama nodos={l.nodos} tipos={tipos} cfg={cfg} apilarInicial={l.apilar} base={base} titulo={l.titulo} pie={pie} archivo={l.archivo}
        marcas={l.marcas} leyendaMarcas={l.leyenda} enlaceUnidad={() => null} compacto marcaAgua={l.marcaAgua}
        {...(sincronizar ? { vistaExterna: vista, onVista: setVista } : {})} />
    </div>
  );
  return (
    <div className="flex flex-col gap-2">
      <label className="flex items-center gap-2 self-end text-xs text-muted">
        <input type="checkbox" checked={sincronizar} onChange={(e) => setSincronizar(e.target.checked)} /> Mover y acercar los dos a la vez
      </label>
      <div className="grid gap-4 xl:grid-cols-2">{lado(antes)}{lado(despues)}</div>
    </div>
  );
}
