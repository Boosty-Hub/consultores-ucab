import Link from "next/link";
import { notFound } from "next/navigation";
import { DocumentoInforme } from "@/components/Informe";
import { Imprimir } from "@/components/Imprimir";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { armarEntregable } from "@/lib/informe";
import { mascaraDe } from "@/lib/nombres";

/** Vista previa con los datos vivos. Las notas internas se ven solo con ?notas=1 y nunca se imprimen. */
export default async function VistaInforme({ params, searchParams }: PageProps<"/p/[codigo]/informe/[id]/vista">) {
  const { codigo, id } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  if ((await rolEnProyecto(p.id)) === "coordinacion") notFound();
  const notas = sp.notas === "1";
  const doc = await armarEntregable(await supa(), p, id, await mascaraDe(p), notas);
  if (!doc) notFound();
  const ruta = `/p/${p.codigo}/informe/${id}`;
  return (
    <>
      <div className="no-imprimir flex flex-wrap items-center gap-3 text-sm">
        <Link href={ruta} className="text-xs text-muted">← Volver al editor</Link>
        <span className="flex-1" />
        <Link href={`${ruta}/vista${notas ? "" : "?notas=1"}`} className="btn-ghost py-1 text-xs">{notas ? "Ocultar notas internas" : "Ver notas internas"}</Link>
        <Imprimir />
      </div>
      <p className="no-imprimir text-xs text-muted">Vista previa con los datos de hoy. Para entregar, congela una versión: así el documento no cambia aunque cambien los datos.</p>
      <DocumentoInforme e={doc} marcas />
    </>
  );
}
