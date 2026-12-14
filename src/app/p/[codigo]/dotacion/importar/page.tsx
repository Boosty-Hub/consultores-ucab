import Link from "next/link";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { ImportadorTabla } from "./ImportadorTabla";

export default async function ImportarTabla({ params, searchParams }: PageProps<"/p/[codigo]/dotacion/importar">) {
  const { codigo } = await params;
  const sp = await searchParams;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const [{ data: docs }, { data: imps }] = await Promise.all([
    s.schema("evidencia").from("documento").select("id, titulo, nombre_archivo").eq("proyecto_id", p.id).order("titulo"),
    s.schema("org").from("importacion_tabla").select("documento_id").eq("proyecto_id", p.id),
  ]);
  const n = new Map<string, number>();
  for (const i of imps ?? []) n.set(i.documento_id, (n.get(i.documento_id) ?? 0) + 1);
  const documentos = (docs ?? []).filter((d) => /\.(xlsx|xlsm|xls|csv)$/i.test(d.nombre_archivo)).map((d) => ({ ...d, lecturas: n.get(d.id) ?? 0 }));
  const inicial = typeof sp.doc === "string" && documentos.some((d) => d.id === sp.doc) ? sp.doc : null;

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/p/${p.codigo}/dotacion`} className="text-xs text-muted hover:text-fg">← Dotación</Link>
        <h2 className="font-display text-lg font-semibold">Importar tabla</h2>
        <p className="max-w-3xl text-sm text-muted">
          Elige el archivo, marca qué es cada columna (unidad, cargo, período y las cifras), mira la vista previa con los errores y confirma.
          Los nombres de unidad se cruzan con el catálogo; los que no reconozca pasan a la bandeja de Unidades. El mapeo se puede guardar como plantilla para el próximo archivo con el mismo formato.
          No se guardan nombres de personas ni montos.
        </p>
      </div>
      {rol === "coordinacion"
        ? <div className="card p-5 text-sm text-muted">Tu rol puede ver la dotación, pero no importar tablas.</div>
        : <ImportadorTabla key={inicial ?? "nuevo"} proyectoId={p.id} codigo={p.codigo} documentos={documentos} inicial={inicial} />}
    </>
  );
}
