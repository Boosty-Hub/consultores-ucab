import Link from "next/link";
import { supa } from "@/lib/supabase/server";
import { proyectoPorCodigo, rolEnProyecto } from "@/lib/datos";
import { plantillaDe } from "@/lib/importar-cargos";
import { Importador } from "./Importador";

export default async function ImportarCargos({ params }: PageProps<"/p/[codigo]/cargos/importar">) {
  const { codigo } = await params;
  const p = await proyectoPorCodigo(codigo);
  const rol = await rolEnProyecto(p.id);
  const s = await supa();
  const [{ data: docs }, { data: cargos }, pl] = await Promise.all([
    s.schema("evidencia").from("documento").select("id, titulo, nombre_archivo, tamano").eq("proyecto_id", p.id).order("titulo"),
    s.schema("org").from("cargo").select("documento_id").eq("proyecto_id", p.id).limit(10000),
    plantillaDe(s, p.id),
  ]);
  const n = new Map<string, number>();
  for (const c of cargos ?? []) if (c.documento_id) n.set(c.documento_id, (n.get(c.documento_id) ?? 0) + 1);
  const documentos = (docs ?? []).filter((d) => /\.(zip|pdf|docx)$/i.test(d.nombre_archivo)).map((d) => ({ ...d, cargos: n.get(d.id) ?? 0 }));
  // Los zip primero: es como suelen llegar las descripciones de cargo.
  documentos.sort((a, b) => Number(/\.zip$/i.test(b.nombre_archivo)) - Number(/\.zip$/i.test(a.nombre_archivo)) || a.titulo.localeCompare(b.titulo));

  return (
    <>
      <div className="flex flex-col gap-1">
        <Link href={`/p/${p.codigo}/cargos`} className="text-xs text-muted hover:text-fg">← Cargos</Link>
        <h2 className="font-display text-lg font-semibold">Importar descripciones de cargo</h2>
        <p className="max-w-3xl text-sm text-muted">
          Lee los documentos del proyecto, separa cada descripción por las etiquetas de la{" "}
          <Link href={`/p/${p.codigo}/cargos/plantilla`} className="text-accent">plantilla de lectura</Link> ({pl.nombre}) y ubica cada cargo en su unidad del catálogo.
          Los nombres de unidad que no reconozca pasan a la bandeja de Unidades, con una sugerencia.
        </p>
      </div>
      {rol === "coordinacion"
        ? <div className="card p-5 text-sm text-muted">Tu rol puede ver los cargos, pero no importarlos.</div>
        : <Importador proyectoId={p.id} codigo={p.codigo} plantillaId={pl.id} documentos={documentos} />}
    </>
  );
}
