import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentoInforme } from "@/components/Informe";
import { Imprimir } from "@/components/Imprimir";
import { supa } from "@/lib/supabase/server";
import { diaCaracas, fechaCorta, proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import type { EntregableR } from "@/lib/informe-campos";

/** Versión congelada: se muestra tal como se guardó, con su huella (sha-256) para comprobar que no cambió. */
export default async function VersionInforme({ params }: PageProps<"/p/[codigo]/informe/[id]/v/[n]">) {
  const { codigo, id, n } = await params;
  const p = await proyectoPorCodigo(codigo);
  if ((await rolEnProyecto(p.id)) === "coordinacion") notFound();
  const s = await supa();
  const { data: v } = await s.schema("entregables").from("version").select("numero, etiqueta, motivo, contenido, hash, congelado_por, congelado_en").eq("entregable_id", id).eq("proyecto_id", p.id).eq("numero", Number(n) || 0).maybeSingle();
  if (!v) notFound();
  const { data: quien } = v.congelado_por ? await s.schema("core").from("perfil").select("nombre").eq("id", v.congelado_por).maybeSingle() : { data: null };
  const pie = (
    <footer className="border-t border-line pt-3 text-xs text-muted">
      Versión {v.etiqueta} · congelada el {fechaCorta(diaCaracas(v.congelado_en))}{quien ? ` por ${quien.nombre}` : ""} · {v.motivo}<br />
      Huella sha-256: <span className="break-all font-mono">{v.hash}</span>
    </footer>
  );
  return (
    <>
      <div className="no-imprimir flex flex-wrap items-center gap-3 text-sm">
        <Link href={`/p/${p.codigo}/informe/${id}`} className="text-xs text-muted">← Volver al editor</Link>
        <span className="flex-1" />
        <Imprimir />
      </div>
      <DocumentoInforme e={v.contenido as EntregableR} pie={pie} />
    </>
  );
}
