import Link from "next/link";
import { notFound } from "next/navigation";
import { ActaRonda } from "@/components/Ronda";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import type { RondaDatos } from "@/lib/validacion-campos";

export default async function ActaEquipo({ params }: PageProps<"/p/[codigo]/validacion/[ronda]/acta">) {
  const { codigo, ronda } = await params;
  const p = await proyectoPorCodigo(codigo);
  if ((await rolEnProyecto(p.id)) === "coordinacion") notFound();
  const s = await supa();
  const { data, error } = await s.schema("portal").rpc("ronda_datos", { p_ronda: ronda });
  if (error || !data) notFound();
  const d = data as RondaDatos;
  const base = `/p/${p.codigo}/validacion/${ronda}`;
  return (
    <>
      <div className="no-imprimir flex flex-wrap items-center gap-2 text-sm">
        <Link href={base} className="text-xs text-muted">← Ronda</Link>
        <span className="flex-1" />
        <a href={`${base}/paquete?solo=acta`} className="btn-ghost py-1 text-xs">Acta en Word</a>
        {d.ronda.estado === "cerrada" && d.ronda.resultado === "validada" && <><a href={`${base}/paquete`} className="btn-ghost py-1 text-xs">Paquete en Word</a><a href={`${base}/pdf?paquete=1`} className="btn-ghost py-1 text-xs">Paquete para Presidencia (PDF)</a></>}
        <a href={`${base}/pdf`} className="btn py-1 text-xs">Acta en PDF</a>
      </div>
      <ActaRonda d={d} />
    </>
  );
}
