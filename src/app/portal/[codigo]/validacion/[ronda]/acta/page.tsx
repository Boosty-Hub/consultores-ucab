import Link from "next/link";
import { notFound } from "next/navigation";
import { ActaRonda } from "@/components/Ronda";
import { supa } from "@/lib/supabase/server";
import { requerirCliente } from "@/lib/sesion";
import type { RondaDatos } from "@/lib/validacion-campos";

/** Acta de validación de una ronda: comité, enlace y (si cerró validada) lectores. */
export default async function ActaPortal({ params }: PageProps<"/portal/[codigo]/validacion/[ronda]/acta">) {
  await requerirCliente();
  const { codigo, ronda } = await params;
  const s = await supa();
  const [{ data, error }, { data: mios }] = await Promise.all([s.schema("portal").rpc("ronda_datos", { p_ronda: ronda }), s.schema("portal").rpc("mis_proyectos")]);
  if (error || !data) notFound();
  const d = data as RondaDatos;
  const roles = ((mios ?? []) as { codigo: string; roles: string[] }[]).find((p) => p.codigo === codigo.toUpperCase())?.roles ?? [];
  const base = `/portal/${codigo.toUpperCase()}/validacion/${ronda}`;
  const paquete = d.ronda.estado === "cerrada" && d.ronda.resultado === "validada" && roles.some((r) => r === "comite" || r === "enlace");
  return (
    <>
      <div className="no-imprimir flex flex-wrap items-center gap-2 text-sm">
        <Link href={base} className="text-xs text-muted">← Ronda</Link>
        <span className="flex-1" />
        {paquete && <a href={`${base}/paquete`} className="btn-ghost py-1 text-xs">Paquete en Word</a>}
        {d.ronda.estado === "cerrada" && d.ronda.resultado === "validada" && <a href={`${base}/pdf?paquete=1`} className="btn-ghost py-1 text-xs">Paquete para Presidencia (PDF)</a>}
        <a href={`${base}/pdf`} className="btn py-1 text-xs">Acta en PDF</a>
      </div>
      <ActaRonda d={d} />
    </>
  );
}
